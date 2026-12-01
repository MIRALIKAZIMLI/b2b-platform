export {
  CatalogImportModule,
  CatalogModule,
  CatalogWorkerModule,
  ProductSearchIndexModule,
} from './catalog.module';
export { ProductReindexService } from './search/product-reindex.service';
export {
  type ImportBrandRef,
  type ImportCategoryRef,
  type ImportPriceTemplateRow,
  type ImportProductMatch,
  type ImportSkuMatches,
  type ImportUnitRef,
  type ImportVariantMatch,
  ProductImportLookup,
} from './product-import-lookup';
export {
  CatalogImportWriterModule,
  type ImportProductWrite,
  type ImportWriteResult,
  isImportSkuTaken,
  ProductImportWriter,
} from './product-import-writer';
export { type CatalogSeedResult, seedCatalog } from './catalog.seed';
export { SEED_CATEGORIES, type SeedCategory } from './seed/categories';
export { SEED_UNIT_CONVERSIONS, SEED_UNITS } from './seed/units';
export {
  type NewUnit,
  type UnitCatalogView,
  type UnitConversionInput,
  type UnitConversionView,
  type UnitPatch,
  UnitsService,
  type UnitView,
} from './units.service';
export { type ActivityTypeAdminView, ActivityTypesAdminService } from './activity-types.service';
export { BrandStateMachine } from './brand.state-machine';
export {
  type AdminBrandView,
  type BrandDecision,
  type BrandOptionView,
  type BrandRequestView,
  BrandsService,
} from './brands.service';
export { CategoriesService, type CategoryView, visibleCategories } from './categories.service';
// Başka modüllerin FK'ları için tablo tanımları (F3.3a: ürün ve ambalaj birimi, kategori, marka).
export { brands, categories, unitConversions, units } from './catalog.schema';
export { ProductStateMachine } from './product.state-machine';
export { checkOrderQuantity, toBaseQty } from './packaging-rules';
export {
  BROWSE_PRICE_PORT,
  type BrowsePricePort,
  type BrowsePriceRequest,
  PRODUCT_PRICE_LIST_PORT,
  type ProductPriceListPort,
} from './browse-price.port';
