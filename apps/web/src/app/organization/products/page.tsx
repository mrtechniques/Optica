'use client';

import { PRODUCT_TYPES } from '@optica/validators';
import { useQuery } from '@tanstack/react-query';
import {
  Download,
  FolderTree,
  Loader2,
  PackagePlus,
  Search,
  Tags,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { catalogApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';

const PRODUCT_TYPE_LABELS: Record<string, string> = {
  SPECTACLE_FRAME: 'Spectacle Frame',
  OPHTHALMIC_LENS: 'Ophthalmic Lens',
  CONTACT_LENS: 'Contact Lens',
  SUNGLASSES: 'Sunglasses',
  READING_GLASSES: 'Reading Glasses',
  ACCESSORY: 'Accessory',
  OPTICAL_CARE: 'Optical Care',
  OTHER: 'Other',
};

export default function ProductsPage() {
  const [search, setSearch] = useState('');
  const [productType, setProductType] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [brandId, setBrandId] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'createdAt' | 'productCode'>('createdAt');
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });

  const { data: categories } = useQuery({
    queryKey: ['catalog', 'categories'],
    queryFn: () => catalogApi.listCategories(),
  });

  const { data: brands } = useQuery({
    queryKey: ['catalog', 'brands'],
    queryFn: () => catalogApi.listBrands(),
  });

  const isActiveParam =
    statusFilter === 'all' ? undefined : statusFilter === 'active' ? 'true' : 'false';

  const { data, isLoading, error } = useQuery({
    queryKey: [
      'catalog',
      'products',
      search,
      productType,
      categoryId,
      brandId,
      isActiveParam,
      sortBy,
      page,
    ],
    queryFn: () =>
      catalogApi.listProducts({
        q: search.trim() || undefined,
        productType: productType || undefined,
        categoryId: categoryId || undefined,
        brandId: brandId || undefined,
        isActive: isActiveParam,
        sortBy,
        sortOrder: sortBy === 'createdAt' ? 'desc' : 'asc',
        page,
        limit: 20,
      }),
  });

  const permissions = new Set(context?.permissions ?? []);
  const canCreate = context?.isOwner || permissions.has('products.create');
  const canImport = context?.isOwner || permissions.has('products.import');
  const canExport = context?.isOwner || permissions.has('products.export');
  const canManageCategories =
    context?.isOwner || permissions.has('products.manage_categories');
  const canManageBrands =
    context?.isOwner || permissions.has('products.manage_brands');

  async function handleExport() {
    setExportError('');
    setExporting(true);
    try {
      const { fileName, blob } = await catalogApi.exportCsv({
        q: search.trim() || undefined,
        productType: productType || undefined,
        categoryId: categoryId || undefined,
        brandId: brandId || undefined,
        isActive: isActiveParam,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(
        err instanceof ApiClientError ? err.message : 'Failed to export products CSV',
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <WorkspaceShell
      title="Product Catalogue"
      subtitle="Organization-wide optical frames, lenses, contact lenses, sunglasses, and accessories with multi-variant SKUs."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Products' },
      ]}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/organization/products/categories"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FolderTree className="h-3.5 w-3.5" />
            {canManageCategories ? 'Categories' : 'View Categories'}
          </Link>
          <Link
            href="/organization/products/brands"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Tags className="h-3.5 w-3.5" />
            {canManageBrands ? 'Brands' : 'View Brands'}
          </Link>
          {canImport ? (
            <Link
              href="/organization/products/import"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <Upload className="h-3.5 w-3.5" />
              Import CSV
            </Link>
          ) : null}
          {canExport ? (
            <button
              type="button"
              onClick={handleExport}
              disabled={exporting}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {exporting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Export CSV
            </button>
          ) : null}
          {canCreate ? (
            <Link
              href="/organization/products/new"
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-teal-800"
            >
              <PackagePlus className="h-3.5 w-3.5" />
              New Product
            </Link>
          ) : null}
        </div>
      }
    >
      {exportError ? <FormAlert variant="error" message={exportError} /> : null}
      {error instanceof Error ? (
        <FormAlert variant="error" message={error.message} />
      ) : null}

      <div className="mb-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search name, code, SKU, barcode, model..."
            className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm text-slate-900 focus:border-teal-600 focus:outline-none"
          />
        </div>

        <select
          value={productType}
          onChange={(e) => {
            setProductType(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All product types</option>
          {PRODUCT_TYPES.map((t) => (
            <option key={t} value={t}>
              {PRODUCT_TYPE_LABELS[t] ?? t}
            </option>
          ))}
        </select>

        <select
          value={categoryId}
          onChange={(e) => {
            setCategoryId(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All categories</option>
          {(categories ?? []).map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.parent ? `${cat.parent.name} / ${cat.name}` : cat.name}
            </option>
          ))}
        </select>

        <select
          value={brandId}
          onChange={(e) => {
            setBrandId(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
        >
          <option value="">All brands</option>
          {(brands ?? []).map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>

        <div className="flex gap-2">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | 'active' | 'inactive');
              setPage(1);
            }}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
          >
            <option value="all">All status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <select
            value={sortBy}
            onChange={(e) =>
              setSortBy(e.target.value as 'name' | 'createdAt' | 'productCode')
            }
            className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-sm text-slate-700"
          >
            <option value="createdAt">Newest</option>
            <option value="name">Name</option>
            <option value="productCode">Code</option>
          </select>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Product</th>
                <th className="px-4 py-3">Type &amp; Brand</th>
                <th className="px-4 py-3">Tax / HSN</th>
                <th className="px-4 py-3">Variants &amp; Price</th>
                <th className="px-4 py-3">Active Branch Stock</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-teal-700" />
                    Loading catalogue...
                  </td>
                </tr>
              ) : (data?.items.length ?? 0) === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    No products found matching your filters.
                  </td>
                </tr>
              ) : (
                data?.items.map((product) => {
                  const firstVariant = product.variants[0];
                  const branchAvailable = product.variants.reduce(
                    (sum, v) =>
                      sum + Number(v.activeBranchStock?.availableQuantity ?? 0),
                    0,
                  );
                  return (
                    <tr key={product.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/organization/products/${product.id}`}
                          className="font-medium text-slate-900 hover:text-teal-700"
                        >
                          {product.name}
                        </Link>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono text-slate-600">
                            {product.productCode}
                          </span>
                          {product.modelNumber ? (
                            <span>• Model {product.modelNumber}</span>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                          {PRODUCT_TYPE_LABELS[product.productType] ??
                            product.productType}
                        </span>
                        <div className="mt-1 text-xs text-slate-500">
                          {product.brand?.name ?? 'Unbranded'}
                          {product.category ? ` • ${product.category.name}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        <div>{product.taxCategory}</div>
                        <div className="text-slate-500">
                          {product.hsnCode ? `HSN ${product.hsnCode}` : 'No HSN'}
                          {product.gstRate ? ` • GST ${product.gstRate}%` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="text-xs font-medium text-slate-800">
                          {product.variants.length}{' '}
                          {product.variants.length === 1 ? 'variant' : 'variants'}
                        </div>
                        {firstVariant ? (
                          <div className="mt-0.5 font-mono text-xs text-slate-500">
                            {firstVariant.sku} • ₹
                            {firstVariant.effectiveSellingPrice ??
                              firstVariant.sellingPrice}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 text-xs font-medium text-slate-800">
                        {branchAvailable} {product.inventoryUnit}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            product.isActive
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {product.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Link
                          href={`/organization/products/${product.id}`}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          View
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {data && data.meta.totalPages > 1 ? (
          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <span>
              Page {data.meta.page} of {data.meta.totalPages} ({data.meta.total}{' '}
              products)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= data.meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </WorkspaceShell>
  );
}
