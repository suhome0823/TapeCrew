// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IRestrictedSwapRouter} from "./interfaces/IRestrictedSwapRouter.sol";

interface IUniversalRouterV4 {
    function execute(bytes calldata commands, bytes[] calldata inputs) external payable;
}

/// @notice Restricted BEM→FAB adapter for the official X Layer Universal Router V2.1.2.
/// @dev Builds the single-hop V4 exact-input route on-chain. The caller must be the fixed
/// BEMFabParticipation contract. `routeHash` is a user-facing route version marker; it is
/// checked here and by the participation contract. No arbitrary Universal Router calldata is
/// accepted.
contract UniversalRouterV4Adapter is IRestrictedSwapRouter {
    using SafeERC20 for IERC20;

    struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }
    struct SwapExactInSingle { PoolKey poolKey; bool zeroForOne; uint128 amountIn; uint128 amountOutMinimum; uint256 minHopPriceX36; bytes hookData; }

    IERC20 public immutable bem;
    IERC20 public immutable fab;
    IUniversalRouterV4 public immutable universalRouter;
    address public immutable participation;
    bytes32 public immutable routeHash;
    uint24 public immutable fee;
    int24 public immutable tickSpacing;
    address public immutable hooks;

    error OnlyParticipation();
    error InvalidConfig();
    error RouteNotAllowed();
    error DeadlineExpired();
    error OutputTooLow();

    constructor(
        address bem_,
        address fab_,
        address universalRouter_,
        address participation_,
        bytes32 routeHash_,
        uint24 fee_,
        int24 tickSpacing_,
        address hooks_
    ) {
        if (bem_ == address(0) || fab_ == address(0) || universalRouter_ == address(0) ||
            participation_ == address(0) || routeHash_ == bytes32(0)) revert InvalidConfig();
        bem = IERC20(bem_);
        fab = IERC20(fab_);
        universalRouter = IUniversalRouterV4(universalRouter_);
        participation = participation_;
        routeHash = routeHash_;
        fee = fee_;
        tickSpacing = tickSpacing_;
        hooks = hooks_;
    }

    function swapExactInput(
        address tokenIn,
        address tokenOut,
        uint256 amountIn,
        uint256 minAmountOut,
        uint256 deadline,
        bytes calldata routeData
    ) external returns (uint256 amountOut) {
        if (msg.sender != participation) revert OnlyParticipation();
        if (tokenIn != address(bem) || tokenOut != address(fab)) revert InvalidConfig();
        if (keccak256(routeData) != routeHash) revert RouteNotAllowed();
        if (deadline < block.timestamp) revert DeadlineExpired();

        uint256 beforeBem = bem.balanceOf(address(this));
        uint256 beforeFab = fab.balanceOf(address(this));
        bem.safeTransferFrom(msg.sender, address(this), amountIn);
        uint256 receivedBem = bem.balanceOf(address(this)) - beforeBem;
        if (receivedBem == 0) revert InvalidConfig();
        // Universal Router's router-custody settlement pays from the Universal Router itself.
        // Move the exact input there before executing the V4 plan.
        bem.safeTransfer(address(universalRouter), receivedBem);

        bytes[] memory inputs = new bytes[](1);
        bytes[] memory params = new bytes[](3);
        params[0] = _swapParams(receivedBem, minAmountOut);
        params[1] = _settleParams(receivedBem);
        params[2] = _takeParams(minAmountOut);
        bytes memory actions = hex"060b0f";
        inputs[0] = abi.encode(actions, params);
        universalRouter.execute(hex"10", inputs);

        uint256 actualBemSpent = receivedBem;
        amountOut = fab.balanceOf(address(this)) - beforeFab;
        if (actualBemSpent == 0 || amountOut < minAmountOut) revert OutputTooLow();
        fab.safeTransfer(msg.sender, amountOut);
    }

    function _swapParams(uint256 amountIn, uint256 minAmountOut) private view returns (bytes memory) {
        SwapExactInSingle memory swap = SwapExactInSingle({
            poolKey: PoolKey(address(bem), address(fab), fee, tickSpacing, hooks),
            zeroForOne: true,
            amountIn: uint128(amountIn),
            amountOutMinimum: uint128(minAmountOut),
            minHopPriceX36: 0,
            hookData: bytes("")
        });
        return abi.encode(swap);
    }

    function _settleParams(uint256 amountIn) private view returns (bytes memory) {
        return abi.encode(address(bem), amountIn, false);
    }

    function _takeParams(uint256 minAmountOut) private view returns (bytes memory) {
        return abi.encode(address(fab), minAmountOut);
    }
}
