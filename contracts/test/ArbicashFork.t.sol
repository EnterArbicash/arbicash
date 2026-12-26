// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, console2} from "forge-std/Test.sol";
import {Arbicash} from "../src/Arbicash.sol";
import {Mainnet} from "../script/Mainnet.sol";

interface IToken {
    function balanceOf(address) external view returns (uint256);
    function approve(address, uint256) external returns (bool);
}

interface IWETH is IToken {
    function deposit() external payable;
}

interface IFactory {
    function getPool(address, address, uint24) external view returns (address);
}

interface ISwapRouter02 {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata) external payable returns (uint256);
}

/// A fresh Arbicash against the real NVDA pools, on a fork of Robinhood Chain. A large trade pushes one pool out of
/// line, the way real flow does, and an account that owns no tokens closes the gap.
///
///   FORK_URL=http://127.0.0.1:<port> forge test --match-contract ArbicashForkTest -vv      REHEARSE=1 ./deploy.sh runs it
///
/// Skipped when FORK_URL is unset, so the ordinary test run stays offline.
contract ArbicashForkTest is Test {
    IWETH internal constant WETH = IWETH(Mainnet.WETH);
    IToken internal constant USDG = IToken(Mainnet.USDG);
    address internal constant NVDA = 0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC;
    ISwapRouter02 internal constant ROUTER = ISwapRouter02(0xCaf681a66D020601342297493863E78C959E5cb2);

    Arbicash internal engine;
    address internal wCheap; // NVDA/WETH 0.05%
    address internal wPushed; // NVDA/WETH 1.00%, the pool the trade pushes
    address internal uCheap; // NVDA/USDG 0.05%
    address internal wu; // WETH/USDG 0.01%

    address internal owner = makeAddr("owner");
    address internal treasury = makeAddr("treasury");
    address internal whale = makeAddr("whale");
    address internal nobody = makeAddr("an account with no tokens");
    address internal to = makeAddr("to");

    function setUp() public {
        string memory url = vm.envOr("FORK_URL", string(""));
        if (bytes(url).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(url);
        assertEq(block.chainid, Mainnet.CHAIN_ID, "chain");
        engine = new Arbicash(
            Mainnet.FACTORY, Mainnet.USDG, Mainnet.WETH, Mainnet.STOCK_CODEHASH, owner, treasury, Mainnet.FEE_BPS
        );
        IFactory f = IFactory(Mainnet.FACTORY);
        wCheap = f.getPool(NVDA, Mainnet.WETH, 500);
        wPushed = f.getPool(NVDA, Mainnet.WETH, 10000);
        uCheap = f.getPool(NVDA, Mainnet.USDG, 500);
        wu = f.getPool(Mainnet.WETH, Mainnet.USDG, 100);
        assertTrue(wCheap != address(0) && wPushed != address(0) && uCheap != address(0) && wu != address(0), "pools");
        assertEq(NVDA.codehash, Mainnet.STOCK_CODEHASH, "NVDA is a Robinhood stock token");

        vm.deal(whale, 100 ether);
        vm.startPrank(whale);
        WETH.deposit{value: 60 ether}();
        WETH.approve(address(ROUTER), type(uint256).max);
        vm.stopPrank();
    }

    /// Buys NVDA in its WETH 1.00% pool until `route` pays, and returns the best size on a small grid.
    function _openGap(address[] memory route, address start, uint256 unit) internal returns (uint256 size) {
        for (uint256 i; i < 12; ++i) {
            vm.prank(whale);
            ROUTER.exactInputSingle(
                ISwapRouter02.ExactInputSingleParams(Mainnet.WETH, NVDA, 10000, whale, 0.5 ether, 0, 0)
            );
            uint256 best;
            for (uint256 k = 1; k <= 64; k *= 2) {
                try engine.quote(route, start, unit * k) returns (uint256 used, uint256 out) {
                    if (out > used && out - used > best) (best, size) = (out - used, unit * k);
                } catch {}
            }
            if (size != 0) {
                console2.log("trades of 0.5 WETH needed to open the gap", i + 1);
                return size;
            }
        }
        revert("the push never opened a route that pays");
    }

    function _run(address[] memory route, address start, uint256 size) internal {
        IToken t = IToken(start);
        assertEq(WETH.balanceOf(nobody) + USDG.balanceOf(nobody) + IToken(NVDA).balanceOf(nobody), 0, "no tokens");
        assertEq(t.balanceOf(to), 0);
        assertEq(t.balanceOf(treasury), 0);
        (uint256 used, uint256 out) = engine.quote(route, start, size);
        uint256 want = out - used;
        uint256 wantFee = want / 10;

        vm.prank(nobody);
        uint256 g = gasleft();
        (uint256 profit, uint256 fee) = engine.arb(route, start, size, want - wantFee, to, block.timestamp);
        g -= gasleft();

        assertEq(profit, want, "the cycle earned exactly what the quote said");
        assertEq(fee, wantFee, "the fee is 10% of the profit");
        assertEq(t.balanceOf(to), profit - fee, "`to` received the profit minus the fee");
        assertEq(t.balanceOf(treasury), fee, "the treasury received the fee");
        assertEq(WETH.balanceOf(address(engine)), 0, "engine WETH");
        assertEq(USDG.balanceOf(address(engine)), 0, "engine USDG");
        assertEq(IToken(NVDA).balanceOf(address(engine)), 0, "engine NVDA");
        console2.log("size", size, "profit", profit);
        console2.log("fee", fee, "call gas", g);
    }

    function test_Fork_ClosesARealGapInWeth() public {
        address[] memory route = new address[](2);
        (route[0], route[1]) = (wCheap, wPushed); // buy NVDA where it is cheap, sell it where the trade pushed it up
        _run(route, Mainnet.WETH, _openGap(route, Mainnet.WETH, 0.01 ether));
    }

    function test_Fork_ClosesARealGapInUsdgAcrossThreePools() public {
        address[] memory route = new address[](3);
        (route[0], route[1], route[2]) = (uCheap, wPushed, wu); // USDG to NVDA to WETH and back to USDG
        _run(route, Mainnet.USDG, _openGap(route, Mainnet.USDG, 25e6));
    }

    function test_Fork_ACycleThatDoesNotPayReverts() public {
        address[] memory route = new address[](2);
        (route[0], route[1]) = (wCheap, wPushed);
        uint256 size = _openGap(route, Mainnet.WETH, 0.01 ether);
        address[] memory back = new address[](2);
        (back[0], back[1]) = (wPushed, wCheap); // the same two pools the wrong way round: buys high, sells low
        (uint256 used, uint256 out) = engine.quote(back, Mainnet.WETH, size);
        assertLt(out, used, "the wrong way loses");
        console2.log("would lose", used - out, "on", used);
        vm.expectRevert(abi.encodeWithSelector(Arbicash.Unprofitable.selector, used, out));
        vm.prank(nobody);
        engine.arb(back, Mainnet.WETH, size, 0, to, block.timestamp);
        assertEq(WETH.balanceOf(to), 0);
        assertEq(WETH.balanceOf(treasury), 0);

        // and asking for one unit more than the good route gives reverts too
        (used, out) = engine.quote(route, Mainnet.WETH, size);
        uint256 toYou = (out - used) - (out - used) / 10;
        vm.expectRevert(abi.encodeWithSelector(Arbicash.MinProfit.selector, toYou, toYou + 1));
        vm.prank(nobody);
        engine.arb(route, Mainnet.WETH, size, toYou + 1, to, block.timestamp);
    }

    function test_Fork_APoolTheFactoryDidNotMakeIsRefused() public {
        address fake = makeAddr("fake pool");
        vm.etch(fake, wPushed.code); // the same code at another address: its immutables even name the real tokens
        address[] memory route = new address[](2);
        (route[0], route[1]) = (wCheap, fake);
        vm.expectRevert(Arbicash.NotCanonical.selector);
        engine.arb(route, Mainnet.WETH, 0.1 ether, 0, to, block.timestamp);
    }
}
