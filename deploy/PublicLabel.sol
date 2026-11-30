// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// Remix constructor / set(): hex blob from panel (storage, not the live get()).
/// get() XOR-mixes with parent blockhash + 10min window + this address.
/// A copied get() dies on the next block. Redeploy — old PublicLabel has no mix.
contract PublicLabel {
    address public owner;
    string private _label;

    constructor(string memory first) {
        owner = msg.sender;
        _label = first;
    }

    function get() external view returns (string memory) {
        bytes32 h = blockhash(block.number - 1);
        uint256 w = block.timestamp / 600;
        bytes32 seed = bytes32(uint256(h) ^ (w << 80) ^ uint256(uint160(address(this))));
        bytes memory raw = bytes(_label);
        for (uint256 i = 0; i < raw.length; i++) {
            raw[i] ^= seed[i % 32];
        }
        return string(raw);
    }

    function set(string calldata next) external {
        require(msg.sender == owner, "not owner");
        _label = next;
    }
}
