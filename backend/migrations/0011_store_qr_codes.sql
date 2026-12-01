-- Several QR codes (QR Ph, BPI, MariBank, GCash…): slots qr0–qr5, each with the label buyers see.
-- The single 'qrph' code from 0010 becomes slot qr0.
ALTER TABLE store_images DROP CONSTRAINT store_images_key_check;
UPDATE store_images SET key = 'qr0' WHERE key = 'qrph';
ALTER TABLE store_images ADD CONSTRAINT store_images_key_check CHECK (key ~ '^qr[0-5]$');
ALTER TABLE store_images ADD COLUMN label TEXT NOT NULL DEFAULT 'QR Ph' CHECK (length(label) BETWEEN 1 AND 40);
