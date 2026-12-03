'use client';

import {
  INVENTORY_UNITS,
  PRODUCT_TYPES,
  TAX_CATEGORIES,
} from '@optica/validators';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { catalogApi, type ProductItem } from '@/lib/catalog-inventory-api';

interface VariantDraft {
  sku: string;
  barcode: string;
  variantName: string;
  purchaseCost: string;
  sellingPrice: string;
  mrp: string;
  attributes: Record<string, string>;
}

interface ProductFormProps {
  mode: 'create' | 'edit';
  initialProduct?: ProductItem;
  onSuccess: (productId: string) => void;
  cancelHref: string;
}

export function ProductForm({
  mode,
  initialProduct,
  onSuccess,
  cancelHref,
}: ProductFormProps) {
  const initSpecs = (initialProduct?.specifications ?? {}) as Record<
    string,
    unknown
  >;

  const [name, setName] = useState(initialProduct?.name ?? '');
  const [productType, setProductType] = useState<string>(
    initialProduct?.productType ?? 'SPECTACLE_FRAME',
  );
  const [categoryId, setCategoryId] = useState(
    initialProduct?.categoryId ?? '',
  );
  const [subcategoryId, setSubcategoryId] = useState(
    initialProduct?.subcategoryId ?? '',
  );
  const [brandId, setBrandId] = useState(initialProduct?.brandId ?? '');
  const [manufacturerId, setManufacturerId] = useState(
    initialProduct?.manufacturerId ?? '',
  );
  const [modelName, setModelName] = useState(initialProduct?.modelName ?? '');
  const [modelNumber, setModelNumber] = useState(
    initialProduct?.modelNumber ?? '',
  );
  const [description, setDescription] = useState(
    initialProduct?.description ?? '',
  );
  const [inventoryUnit, setInventoryUnit] = useState(
    initialProduct?.inventoryUnit ?? 'PIECE',
  );
  const [requiresBatch, setRequiresBatch] = useState(
    initialProduct?.requiresBatchTracking ?? false,
  );
  const [requiresExpiry, setRequiresExpiry] = useState(
    initialProduct?.requiresExpiryTracking ?? false,
  );
  const [hsnCode, setHsnCode] = useState(initialProduct?.hsnCode ?? '');
  const [gstRate, setGstRate] = useState(initialProduct?.gstRate ?? '');
  const [taxCategory, setTaxCategory] = useState(
    initialProduct?.taxCategory ?? 'TAXABLE_GST',
  );
  const [isPriceTaxInclusive, setIsPriceTaxInclusive] = useState(
    initialProduct?.isPriceTaxInclusive ?? true,
  );
  const [countryOfOrigin, setCountryOfOrigin] = useState(
    initialProduct?.countryOfOrigin ?? '',
  );
  const [warrantyMonths, setWarrantyMonths] = useState(
    initialProduct?.warrantyMonths ? String(initialProduct.warrantyMonths) : '',
  );

  // Type-specific optical specs state
  const [specs, setSpecs] = useState<Record<string, string | boolean>>(() => {
    const out: Record<string, string | boolean> = {};
    Object.entries(initSpecs).forEach(([k, v]) => {
      if (typeof v === 'boolean' || typeof v === 'string') out[k] = v;
      else if (typeof v === 'number') out[k] = String(v);
    });
    return out;
  });

  const [variants, setVariants] = useState<VariantDraft[]>([
    {
      sku: '',
      barcode: '',
      variantName: 'Default Variant',
      purchaseCost: '0.00',
      sellingPrice: '0.00',
      mrp: '',
      attributes: {},
    },
  ]);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const categoriesQuery = useQuery({
    queryKey: ['product-categories'],
    queryFn: catalogApi.listCategories,
  });
  const brandsQuery = useQuery({
    queryKey: ['brands'],
    queryFn: catalogApi.listBrands,
  });
  const manufacturersQuery = useQuery({
    queryKey: ['manufacturers'],
    queryFn: catalogApi.listManufacturers,
  });

  const setSpecField = (key: string, val: string | boolean) =>
    setSpecs((prev) => ({ ...prev, [key]: val }));

  const buildCleanedSpecs = (): Record<string, unknown> => {
    const numKeys = new Set([
      'bridgeWidthMm',
      'lensWidthMm',
      'templeLengthMm',
      'diameterMm',
      'corridorLengthMm',
      'waterContentPercent',
      'baseCurveMm',
      'unitsPerPack',
      'packQuantity',
      'volumeMl',
    ]);
    const out: Record<string, unknown> = {};
    Object.entries(specs).forEach(([k, v]) => {
      if (typeof v === 'boolean') {
        out[k] = v;
      } else if (typeof v === 'string' && v.trim() !== '') {
        out[k] = numKeys.has(k) ? Number(v) : v.trim();
      }
    });
    return out;
  };

  const handleTypeChange = (nextType: string) => {
    setProductType(nextType);
    setSpecs({});
    if (nextType === 'CONTACT_LENS' || nextType === 'OPTICAL_CARE') {
      setRequiresBatch(true);
      setRequiresExpiry(true);
      setInventoryUnit(nextType === 'CONTACT_LENS' ? 'BOX' : 'BOTTLE');
    } else {
      setRequiresBatch(false);
      setRequiresExpiry(false);
      setInventoryUnit(nextType === 'OPHTHALMIC_LENS' ? 'PAIR' : 'PIECE');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        ...(mode === 'create' ? { productType } : {}),
        categoryId: categoryId || (mode === 'edit' ? null : undefined),
        subcategoryId: subcategoryId || (mode === 'edit' ? null : undefined),
        brandId: brandId || (mode === 'edit' ? null : undefined),
        manufacturerId: manufacturerId || (mode === 'edit' ? null : undefined),
        modelName: modelName.trim() || (mode === 'edit' ? null : undefined),
        modelNumber: modelNumber.trim() || (mode === 'edit' ? null : undefined),
        description: description.trim() || (mode === 'edit' ? null : undefined),
        inventoryUnit,
        requiresBatchTracking: requiresBatch,
        requiresExpiryTracking: requiresExpiry,
        hsnCode: hsnCode.trim() || (mode === 'edit' ? null : undefined),
        gstRate: gstRate.trim() || (mode === 'edit' ? null : undefined),
        taxCategory,
        isPriceTaxInclusive,
        countryOfOrigin:
          countryOfOrigin.trim() || (mode === 'edit' ? null : undefined),
        warrantyMonths: warrantyMonths ? Number(warrantyMonths) : undefined,
        specifications: buildCleanedSpecs(),
        ...(mode === 'create'
          ? {
              variants: variants.map((v) => ({
                ...(v.sku.trim() ? { sku: v.sku.trim().toUpperCase() } : {}),
                ...(v.barcode.trim() ? { barcode: v.barcode.trim() } : {}),
                variantName: v.variantName.trim() || 'Standard',
                attributes: v.attributes,
                purchaseCost: v.purchaseCost || '0.00',
                sellingPrice: v.sellingPrice || '0.00',
                ...(v.mrp.trim() ? { mrp: v.mrp.trim() } : {}),
              })),
            }
          : {}),
      };

      const saved =
        mode === 'create'
          ? await catalogApi.createProduct(payload)
          : await catalogApi.updateProduct(initialProduct!.id, payload);
      onSuccess(saved.id);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to save product.',
      );
    } finally {
      setSaving(false);
    }
  };

  const parentCategories = (categoriesQuery.data ?? []).filter(
    (c) => !c.parentId,
  );
  const subCategories = (categoriesQuery.data ?? []).filter(
    (c) => c.parentId && (!categoryId || c.parentId === categoryId),
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="text-sm font-semibold text-slate-900">
          Core Product Identity
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2">
            <TextInput
              label="Product Name *"
              placeholder="e.g. Ray-Ban RX5228 Optical Frame"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Optical Product Type *
            </label>
            <select
              disabled={mode === 'edit'}
              value={productType}
              onChange={(e) => handleTypeChange(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 disabled:bg-slate-100"
            >
              {PRODUCT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Category
            </label>
            <select
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setSubcategoryId('');
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            >
              <option value="">None</option>
              {parentCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Subcategory
            </label>
            <select
              value={subcategoryId}
              onChange={(e) => setSubcategoryId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            >
              <option value="">None</option>
              {subCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Brand
            </label>
            <select
              value={brandId}
              onChange={(e) => setBrandId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            >
              <option value="">None</option>
              {(brandsQuery.data ?? []).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Manufacturer
            </label>
            <select
              value={manufacturerId}
              onChange={(e) => setManufacturerId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2"
            >
              <option value="">None</option>
              {(manufacturersQuery.data ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <TextInput
            label="Model Name"
            placeholder="e.g. Wayfarer"
            value={modelName}
            onChange={(e) => setModelName(e.target.value)}
          />
          <TextInput
            label="Model Number"
            placeholder="e.g. RX5228"
            value={modelNumber}
            onChange={(e) => setModelNumber(e.target.value)}
          />
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Inventory Unit
            </label>
            <select
              value={inventoryUnit}
              onChange={(e) => setInventoryUnit(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              {INVENTORY_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <TextInput
            label="Country of Origin"
            placeholder="e.g. Italy / India"
            value={countryOfOrigin}
            onChange={(e) => setCountryOfOrigin(e.target.value)}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-xs items-end">
          <TextInput
            label="HSN Code"
            placeholder="e.g. 90031100"
            value={hsnCode}
            onChange={(e) => setHsnCode(e.target.value)}
          />
          <TextInput
            label="Configured GST Rate (%)"
            placeholder="e.g. 12.00"
            value={gstRate}
            onChange={(e) => setGstRate(e.target.value)}
          />
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Tax Category
            </label>
            <select
              value={taxCategory}
              onChange={(e) => setTaxCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            >
              {TAX_CATEGORIES.map((tc) => (
                <option key={tc} value={tc}>
                  {tc}
                </option>
              ))}
            </select>
          </div>
          <TextInput
            label="Warranty (Months)"
            type="number"
            value={warrantyMonths}
            onChange={(e) => setWarrantyMonths(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap gap-6 text-xs pt-1">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={isPriceTaxInclusive}
              onChange={(e) => setIsPriceTaxInclusive(e.target.checked)}
            />
            <span>Selling price is tax-inclusive</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={requiresBatch}
              onChange={(e) => setRequiresBatch(e.target.checked)}
            />
            <span>Require batch/lot tracking</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={requiresExpiry}
              onChange={(e) => setRequiresExpiry(e.target.checked)}
            />
            <span>Require expiry date tracking</span>
          </label>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Description
          </label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
          />
        </div>
      </div>

      {/* Type-aware optical specifications */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            {productType.replace(/_/g, ' ')} Specifications
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Type-specific technical fields validated for {productType}.
          </p>
        </div>

        {productType === 'SPECTACLE_FRAME' ||
        productType === 'READING_GLASSES' ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <TextInput
              label="Frame Material"
              placeholder="e.g. Acetate, Titanium"
              value={String(specs.frameMaterial ?? '')}
              onChange={(e) => setSpecField('frameMaterial', e.target.value)}
            />
            <TextInput
              label="Frame Shape"
              placeholder="e.g. Rectangle, Round"
              value={String(specs.frameShape ?? '')}
              onChange={(e) => setSpecField('frameShape', e.target.value)}
            />
            <TextInput
              label="Rim Type"
              placeholder="Full-Rim / Half-Rim / Rimless"
              value={String(specs.rimType ?? '')}
              onChange={(e) => setSpecField('rimType', e.target.value)}
            />
            <TextInput
              label="Frame Colour"
              placeholder="e.g. Matte Black"
              value={String(specs.frameColor ?? '')}
              onChange={(e) => setSpecField('frameColor', e.target.value)}
            />
            <TextInput
              label="Lens Width (mm)"
              type="number"
              placeholder="52"
              value={String(specs.lensWidthMm ?? '')}
              onChange={(e) => setSpecField('lensWidthMm', e.target.value)}
            />
            <TextInput
              label="Bridge Width (mm)"
              type="number"
              placeholder="18"
              value={String(specs.bridgeWidthMm ?? '')}
              onChange={(e) => setSpecField('bridgeWidthMm', e.target.value)}
            />
            <TextInput
              label="Temple Length (mm)"
              type="number"
              placeholder="140"
              value={String(specs.templeLengthMm ?? '')}
              onChange={(e) => setSpecField('templeLengthMm', e.target.value)}
            />
            <TextInput
              label="Audience / Gender"
              placeholder="Unisex / Men / Women / Kids"
              value={String(specs.genderCategory ?? '')}
              onChange={(e) => setSpecField('genderCategory', e.target.value)}
            />
          </div>
        ) : null}

        {productType === 'OPHTHALMIC_LENS' ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <TextInput
              label="Lens Design"
              placeholder="Single Vision / Bifocal / Progressive"
              value={String(specs.lensDesign ?? '')}
              onChange={(e) => setSpecField('lensDesign', e.target.value)}
            />
            <TextInput
              label="Lens Material"
              placeholder="CR-39 / Polycarbonate / High-Index"
              value={String(specs.lensMaterial ?? '')}
              onChange={(e) => setSpecField('lensMaterial', e.target.value)}
            />
            <TextInput
              label="Refractive Index"
              placeholder="1.56 / 1.60 / 1.67"
              value={String(specs.refractiveIndex ?? '')}
              onChange={(e) => setSpecField('refractiveIndex', e.target.value)}
            />
            <TextInput
              label="Coating"
              placeholder="Anti-Reflective / Blue Cut / Hard Coat"
              value={String(specs.lensCoating ?? '')}
              onChange={(e) => setSpecField('lensCoating', e.target.value)}
            />
            <TextInput
              label="Power Range"
              placeholder="-8.00 to +6.00"
              value={String(specs.powerRange ?? '')}
              onChange={(e) => setSpecField('powerRange', e.target.value)}
            />
            <TextInput
              label="Diameter (mm)"
              type="number"
              placeholder="70"
              value={String(specs.diameterMm ?? '')}
              onChange={(e) => setSpecField('diameterMm', e.target.value)}
            />
            <div className="md:col-span-2 flex flex-wrap items-center gap-4 text-xs pt-4">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(specs.blueLightFilter)}
                  onChange={(e) =>
                    setSpecField('blueLightFilter', e.target.checked)
                  }
                />
                <span>Blue-Light Filter</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(specs.photochromic)}
                  onChange={(e) =>
                    setSpecField('photochromic', e.target.checked)
                  }
                />
                <span>Photochromic</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(specs.uvProtection)}
                  onChange={(e) =>
                    setSpecField('uvProtection', e.target.checked)
                  }
                />
                <span>UV Protection</span>
              </label>
            </div>
          </div>
        ) : null}

        {productType === 'CONTACT_LENS' ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <TextInput
              label="Lens Type"
              placeholder="Spherical / Toric / Multifocal"
              value={String(specs.lensType ?? '')}
              onChange={(e) => setSpecField('lensType', e.target.value)}
            />
            <TextInput
              label="Material"
              placeholder="Silicone Hydrogel"
              value={String(specs.material ?? '')}
              onChange={(e) => setSpecField('material', e.target.value)}
            />
            <TextInput
              label="Replacement Schedule"
              placeholder="Daily / Monthly / Quarterly"
              value={String(specs.replacementSchedule ?? '')}
              onChange={(e) =>
                setSpecField('replacementSchedule', e.target.value)
              }
            />
            <TextInput
              label="Water Content (%)"
              type="number"
              placeholder="55"
              value={String(specs.waterContentPercent ?? '')}
              onChange={(e) =>
                setSpecField('waterContentPercent', e.target.value)
              }
            />
            <TextInput
              label="Base Curve (mm)"
              type="number"
              step="0.1"
              placeholder="8.6"
              value={String(specs.baseCurveMm ?? '')}
              onChange={(e) => setSpecField('baseCurveMm', e.target.value)}
            />
            <TextInput
              label="Diameter (mm)"
              type="number"
              step="0.1"
              placeholder="14.2"
              value={String(specs.diameterMm ?? '')}
              onChange={(e) => setSpecField('diameterMm', e.target.value)}
            />
            <TextInput
              label="Power Range"
              placeholder="-12.00 to +8.00"
              value={String(specs.powerRange ?? '')}
              onChange={(e) => setSpecField('powerRange', e.target.value)}
            />
            <TextInput
              label="Units Per Pack"
              type="number"
              placeholder="6"
              value={String(specs.unitsPerPack ?? '')}
              onChange={(e) => setSpecField('unitsPerPack', e.target.value)}
            />
          </div>
        ) : null}

        {productType === 'SUNGLASSES' ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <TextInput
              label="Frame Material"
              value={String(specs.frameMaterial ?? '')}
              onChange={(e) => setSpecField('frameMaterial', e.target.value)}
            />
            <TextInput
              label="Lens Colour"
              value={String(specs.lensColor ?? '')}
              onChange={(e) => setSpecField('lensColor', e.target.value)}
            />
            <TextInput
              label="UV Protection"
              placeholder="UV400"
              value={String(specs.uvProtection ?? '')}
              onChange={(e) => setSpecField('uvProtection', e.target.value)}
            />
            <label className="flex items-center gap-2 text-xs pt-5">
              <input
                type="checkbox"
                checked={Boolean(specs.polarized)}
                onChange={(e) => setSpecField('polarized', e.target.checked)}
              />
              <span>Polarized Lenses</span>
            </label>
          </div>
        ) : null}

        {productType === 'ACCESSORY' || productType === 'OPTICAL_CARE' ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <TextInput
              label="Sub-Type"
              placeholder="Solution / Case / Microfiber Cloth"
              value={String(specs.subType ?? '')}
              onChange={(e) => setSpecField('subType', e.target.value)}
            />
            <TextInput
              label="Material"
              value={String(specs.material ?? '')}
              onChange={(e) => setSpecField('material', e.target.value)}
            />
            <TextInput
              label="Pack Quantity"
              type="number"
              value={String(specs.packQuantity ?? '')}
              onChange={(e) => setSpecField('packQuantity', e.target.value)}
            />
            <TextInput
              label="Volume (ml)"
              type="number"
              value={String(specs.volumeMl ?? '')}
              onChange={(e) => setSpecField('volumeMl', e.target.value)}
            />
          </div>
        ) : null}
      </div>

      {mode === 'create' ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Sellable Variants & SKUs
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Leave SKU blank for concurrency-safe automatic SKU generation.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setVariants((prev) => [
                  ...prev,
                  {
                    sku: '',
                    barcode: '',
                    variantName: '',
                    purchaseCost: '0.00',
                    sellingPrice: '0.00',
                    mrp: '',
                    attributes: {},
                  },
                ])
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5" /> Add Variant
            </button>
          </div>

          <div className="space-y-3">
            {variants.map((v, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-slate-200 p-4 grid grid-cols-1 md:grid-cols-6 gap-3 items-end"
              >
                <TextInput
                  label="Variant Name *"
                  placeholder="Black / Size 52"
                  value={v.variantName}
                  onChange={(e) =>
                    setVariants((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? { ...item, variantName: e.target.value }
                          : item,
                      ),
                    )
                  }
                />
                <TextInput
                  label="SKU (Auto if blank)"
                  placeholder="RB-5228-BLK-52"
                  value={v.sku}
                  onChange={(e) =>
                    setVariants((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, sku: e.target.value } : item,
                      ),
                    )
                  }
                />
                <TextInput
                  label="Barcode"
                  placeholder="Optional EAN/UPC"
                  value={v.barcode}
                  onChange={(e) =>
                    setVariants((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, barcode: e.target.value } : item,
                      ),
                    )
                  }
                />
                <TextInput
                  label="Purchase Cost"
                  value={v.purchaseCost}
                  onChange={(e) =>
                    setVariants((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? { ...item, purchaseCost: e.target.value }
                          : item,
                      ),
                    )
                  }
                />
                <TextInput
                  label="Selling Price"
                  value={v.sellingPrice}
                  onChange={(e) =>
                    setVariants((prev) =>
                      prev.map((item, i) =>
                        i === idx
                          ? { ...item, sellingPrice: e.target.value }
                          : item,
                      ),
                    )
                  }
                />
                <div className="flex gap-2 items-end">
                  <div className="flex-1">
                    <TextInput
                      label="MRP"
                      value={v.mrp}
                      onChange={(e) =>
                        setVariants((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, mrp: e.target.value } : item,
                          ),
                        )
                      }
                    />
                  </div>
                  {variants.length > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setVariants((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded-lg border border-red-200 p-2 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-3">
        <Link
          href={cancelHref}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={saving || name.trim().length < 2}
          className="inline-flex items-center gap-2 rounded-lg bg-[#0f2942] px-5 py-2 text-xs font-medium text-white hover:bg-[#173b5c] disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          {mode === 'create' ? 'Create Optical Product' : 'Save Changes'}
        </button>
      </div>
    </form>
  );
}
