// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice The public infrastructure on Robinhood Chain (4663) that Arbicash is built against. None of it is ours: the
///         real pools and tokens live at these addresses. deploy.sh reads them from this file.
library Mainnet {
    uint256 internal constant CHAIN_ID = 4663;
    address internal constant FACTORY = 0x1f7d7550B1b028f7571E69A784071F0205FD2EfA; // Uniswap v3 factory
    address internal constant USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168; // Global Dollar, 6 decimals
    address internal constant WETH = 0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73;
    bytes32 internal constant STOCK_CODEHASH = 0x6c1fdd40002dcb440c7fff6a84171404d279ccb057803b65826f7546acd65630;
    uint16 internal constant FEE_BPS = 1000; // 10% of the profit of a cycle that pays
}
