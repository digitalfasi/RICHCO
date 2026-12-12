-- Configurable business settings. Policies are NOT decided: value = null / status 'unconfirmed' means "not set".
-- Only 'tax.prices_include_tax' comes from the prototype copy ("inclusive of taxes").
-- Rollback: supabase/rollback/20261120100200_settings_defaults.down.sql
insert into public.settings (key, value, is_public, status, description) values
  ('store.currency',                    '"INR"',  true,  'confirmed',      'ISO currency; all money is integer paise'),
  ('shipping.flat_fee_paise',           null,     true,  'unconfirmed',    'Shipping charge below the free threshold, in paise'),
  ('shipping.free_threshold_paise',     null,     true,  'unconfirmed',    'Subtotal (paise) at/above which shipping is free; null = no free shipping'),
  ('tax.gst_rate_percent',              null,     true,  'unconfirmed',    'GST rate in percent (may later become per-product)'),
  ('tax.prices_include_tax',            'true',   true,  'from_prototype', 'Prototype shows prices as "inclusive of taxes"'),
  ('returns.window_days',               null,     true,  'unconfirmed',    'Days after delivery within which returns are accepted'),
  ('returns.enabled',                   null,     true,  'unconfirmed',    'Whether returns are offered'),
  ('orders.cancellation_window_hours',  null,     false, 'unconfirmed',    'Hours after placement during which customers may cancel'),
  ('inventory.reservation_minutes',     null,     false, 'unconfirmed',    'How long stock is reserved during checkout');
