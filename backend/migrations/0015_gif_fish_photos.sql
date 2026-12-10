-- Fish may have an animated GIF as a photo: the fish swimming round its frame.
ALTER TABLE product_photos DROP CONSTRAINT product_photos_content_type_check;
ALTER TABLE product_photos ADD CONSTRAINT product_photos_content_type_check
  CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif'));
