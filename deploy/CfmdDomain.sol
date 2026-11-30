// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// Домен для JS/PHP плагина. Remix → Injected Provider → Polygon.
/// constructor("interseqf.com") — script-домен без https://
/// Потом get() читает плагин, set("new.com") когда меняешь.
contract CfmdDomain {
    address public owner;
    string private _domain;

    constructor(string memory first) {
        owner = msg.sender;
        _domain = first;
    }

    function get() external view returns (string memory) {
        return _domain;
    }

    function set(string calldata next) external {
        require(msg.sender == owner, "not owner");
        _domain = next;
    }
}
