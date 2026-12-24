// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// Number of NAND gates in the netlist of every TapeCode-Test1 NFT, written once at deployment as
/// plain contract code. There is no function and no owner, so nobody can ever change it.
/// Layout: one 0x00 byte, then two bytes per id (0..10001), big endian. 0 = not an active NFT.
/// Anyone can rebuild it from the collection's official metadata and compare (scripts/gates.py).
contract GateTable {
    constructor(bytes memory data) {
        bytes memory code = abi.encodePacked(hex"00", data);
        assembly { return(add(code, 32), mload(code)) }
    }
}
