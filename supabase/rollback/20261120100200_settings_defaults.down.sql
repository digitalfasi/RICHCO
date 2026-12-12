-- Rollback for 20261120100200_settings_defaults.sql (local/dev only; review before any production use)
delete from public.settings where key in ('store.currency','shipping.flat_fee_paise','shipping.free_threshold_paise','tax.gst_rate_percent','tax.prices_include_tax','returns.window_days','returns.enabled','orders.cancellation_window_hours','inventory.reservation_minutes');
