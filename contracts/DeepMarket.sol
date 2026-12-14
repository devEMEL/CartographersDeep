// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {DeepTokens} from "./DeepTokens.sol";

/**
 * @title DeepMarket
 * @notice Fixed-price ERC-6909 Map Fragment marketplace with internal escrow and 5% Energy burn.
 */
abstract contract DeepMarket is DeepTokens {
    uint256 public constant MARKET_FEE_BPS = 500; // 5%
    uint256 public constant BPS_DENOMINATOR = 10_000;

    struct Listing {
        uint256 id;
        address seller;
        uint256 tokenId;
        uint256 amount;
        uint256 pricePerUnit;
        bool active;
    }

    uint256 public nextListingId = 1;
    mapping(uint256 listingId => Listing listing) public listings;

    error NotAFragmentToken(uint256 tokenId);
    error FragmentExpiredOrInvalid(uint256 tokenId);
    error ListingNotActive(uint256 listingId);
    error InvalidBuyAmount(uint256 requested, uint256 available);
    error NotListingSeller();

    event FragmentListed(
        uint256 indexed listingId,
        address indexed seller,
        uint256 indexed tokenId,
        uint256 amount,
        uint256 pricePerUnit
    );
    event FragmentPurchased(
        uint256 indexed listingId,
        address indexed buyer,
        address indexed seller,
        uint256 tokenId,
        uint256 amount,
        uint256 totalPrice,
        uint256 energyBurned
    );
    event ListingCancelled(uint256 indexed listingId, address indexed seller, uint256 tokenId, uint256 amount);

    /**
     * @notice Escrows `amount` of Map Fragment `tokenId` inside the contract at `pricePerUnit` Energy.
     */
    function list(uint256 tokenId, uint256 amount, uint256 pricePerUnit) external returns (uint256 listingId) {
        if (tokenId < FRAGMENT_BASE_ID) revert NotAFragmentToken(tokenId);
        uint256 epoch = currentEpoch();
        if (epoch == 0 || epochEnded()) revert EpochNotActive();
        uint256 minId = FRAGMENT_BASE_ID + epoch * 100;
        if (tokenId < minId || tokenId > minId + 24) revert FragmentExpiredOrInvalid(tokenId);
        if (amount == 0 || pricePerUnit == 0) revert ZeroAmount();

        _transfer(msg.sender, address(this), tokenId, amount);

        listingId = nextListingId++;
        listings[listingId] = Listing({
            id: listingId,
            seller: msg.sender,
            tokenId: tokenId,
            amount: amount,
            pricePerUnit: pricePerUnit,
            active: true
        });

        emit FragmentListed(listingId, msg.sender, tokenId, amount, pricePerUnit);
    }

    /**
     * @notice Purchases `amount` fragments from an active listing using Energy (5% burned, 95% to seller).
     */
    function buy(uint256 listingId, uint256 amount) external {
        Listing storage l = listings[listingId];
        if (!l.active) revert ListingNotActive(listingId);
        if (amount == 0 || amount > l.amount) revert InvalidBuyAmount(amount, l.amount);

        uint256 epoch = currentEpoch();
        if (epoch == 0 || epochEnded()) revert EpochNotActive();
        uint256 minId = FRAGMENT_BASE_ID + epoch * 100;
        if (l.tokenId < minId || l.tokenId > minId + 24) revert FragmentExpiredOrInvalid(l.tokenId);

        uint256 totalPrice = amount * l.pricePerUnit;
        uint256 fee = (totalPrice * MARKET_FEE_BPS) / BPS_DENOMINATOR;
        uint256 sellerProceeds = totalPrice - fee;

        l.amount -= amount;
        if (l.amount == 0) {
            l.active = false;
        }

        _transfer(msg.sender, l.seller, ENERGY_ID, sellerProceeds);
        if (fee > 0) {
            _burn(msg.sender, ENERGY_ID, fee);
        }
        _transfer(address(this), msg.sender, l.tokenId, amount);

        emit FragmentPurchased(listingId, msg.sender, l.seller, l.tokenId, amount, totalPrice, fee);
    }

    /**
     * @notice Cancels an active listing and returns remaining escrowed fragments to the seller.
     */
    function cancel(uint256 listingId) external {
        Listing storage l = listings[listingId];
        if (!l.active) revert ListingNotActive(listingId);
        if (l.seller != msg.sender) revert NotListingSeller();

        uint256 remaining = l.amount;
        l.amount = 0;
        l.active = false;

        _transfer(address(this), msg.sender, l.tokenId, remaining);

        emit ListingCancelled(listingId, msg.sender, l.tokenId, remaining);
    }

    /**
     * @notice Returns all active marketplace listings (useful for frontend display without an indexer).
     */
    function getActiveListings() external view returns (Listing[] memory activeListings) {
        uint256 total = nextListingId - 1;
        uint256 count = 0;
        for (uint256 i = 1; i <= total; ++i) {
            if (listings[i].active) {
                ++count;
            }
        }
        activeListings = new Listing[](count);
        uint256 idx = 0;
        for (uint256 i = 1; i <= total; ++i) {
            if (listings[i].active) {
                activeListings[idx++] = listings[i];
            }
        }
    }
}
