-- Staff price lock per listing. While set, RealTrack feed syncs/pushes and bulk
-- reprices keep the offer's price, fee and proceeds; NULL = feed-managed.
ALTER TABLE "SellerOffer" ADD COLUMN "priceLockedAt" TIMESTAMP(3);
