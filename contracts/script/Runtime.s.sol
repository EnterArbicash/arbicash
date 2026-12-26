// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script} from "forge-std/Script.sol";
import {Arbicash} from "../src/Arbicash.sol";
import {Mainnet} from "./Mainnet.sol";

/// @notice Builds the engine inside forge's own EVM (no node, nothing sent) and writes the runtime code it ends up with.
///         Factory, USDG, WETH and the stock code hash are baked into that code; owner and treasury are storage, so
///         they do not change it. deploy.sh compares this file with the code on chain, byte for byte.
///
///   forge script script/Runtime.s.sol:Runtime        writes out/arbicash-runtime.hex
contract Runtime is Script {
    function run() external {
        Arbicash engine = new Arbicash(
            Mainnet.FACTORY,
            Mainnet.USDG,
            Mainnet.WETH,
            Mainnet.STOCK_CODEHASH,
            address(1),
            address(2),
            Mainnet.FEE_BPS
        );
        vm.writeFile("out/arbicash-runtime.hex", vm.toString(address(engine).code));
    }
}
