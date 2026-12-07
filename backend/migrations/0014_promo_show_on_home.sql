-- Codes the shop advertises in the home page's promo banner. Off by default, so a code made for one
-- customer never shows publicly by accident.
ALTER TABLE promo_codes ADD COLUMN show_on_home BOOLEAN NOT NULL DEFAULT false;
