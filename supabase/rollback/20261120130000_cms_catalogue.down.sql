-- Rollback for 20261120130000_cms_catalogue.sql.
-- NOT AUTOMATICALLY SAFE: it restores the single-collection model (data in product_collections beyond the first collection is lost)
-- and the boolean is_active flag. Use only on local/dev, and restore from backup rather than relying on this in any shared environment.
-- Intentionally left as documentation: write a reviewed, environment-specific down-migration before any production use.
select 'see header comment' as note;