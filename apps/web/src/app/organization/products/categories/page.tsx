'use client';

import { PRODUCT_TYPES } from '@optica/validators';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FolderTree, Loader2, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { catalogApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';

export default function ProductCategoriesPage() {
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const [productType, setProductType] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });

  const { data: categories, isLoading } = useQuery({
    queryKey: ['catalog', 'categories'],
    queryFn: () => catalogApi.listCategories(),
  });

  const canManage =
    context?.isOwner ||
    (context?.permissions ?? []).includes('products.manage_categories');

  async function handleSeedDefaults() {
    setError('');
    setSuccess('');
    setSeeding(true);
    try {
      await catalogApi.seedDefaultCategories();
      setSuccess('Default optical categories seeded for this organization.');
      await queryClient.invalidateQueries({ queryKey: ['catalog', 'categories'] });
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to seed default categories',
      );
    } finally {
      setSeeding(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await catalogApi.createCategory({
        code: code.trim(),
        name: name.trim(),
        parentId: parentId || undefined,
        productType: productType || undefined,
        description: description.trim() || undefined,
      });
      setCode('');
      setName('');
      setParentId('');
      setProductType('');
      setDescription('');
      setSuccess('Category created.');
      await queryClient.invalidateQueries({ queryKey: ['catalog', 'categories'] });
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to create category',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspaceShell
      title="Product Categories"
      subtitle="Organize frames, ophthalmic lenses, contact lenses, sunglasses, and accessories into parent categories and subcategories."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Products', href: '/organization/products' },
        { label: 'Categories' },
      ]}
      actions={
        canManage ? (
          <button
            type="button"
            onClick={handleSeedDefaults}
            disabled={seeding}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {seeding ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            Seed Optical Defaults
          </button>
        ) : null
      }
    >
      {error ? <FormAlert variant="error" message={error} /> : null}
      {success ? <FormAlert variant="success" message={success} /> : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-2">
          <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
            <FolderTree className="h-4 w-4 text-teal-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Configured Categories ({categories?.length ?? 0})
            </h2>
          </div>
          {isLoading ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Loading categories...
            </div>
          ) : (categories?.length ?? 0) === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No categories yet. Seed optical defaults or add a custom category.
            </div>
          ) : (
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Default Type</th>
                  <th className="px-4 py-3">Products</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(categories ?? []).map((cat) => (
                  <tr key={cat.id}>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {cat.code}
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-medium text-slate-900">
                        {cat.parent ? `${cat.parent.name} / ` : ''}
                        {cat.name}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {cat.productType ?? 'Any'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {(cat._count?.products ?? 0) +
                        (cat._count?.subcategoryProducts ?? 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {canManage ? (
          <form
            onSubmit={handleCreate}
            className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <h2 className="text-sm font-semibold text-slate-900">
              Add Category / Subcategory
            </h2>
            <div className="mt-4 space-y-3">
              <TextInput
                label="Category Code *"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="TITANIUM-FRAMES"
                required
              />
              <TextInput
                label="Category Name *"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Titanium Frames"
                required
              />
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Parent Category
                </label>
                <select
                  value={parentId}
                  onChange={(e) => setParentId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Top-level category</option>
                  {(categories ?? [])
                    .filter((c) => !c.parentId)
                    .map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Default Product Type
                </label>
                <select
                  value={productType}
                  onChange={(e) => setProductType(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Not restricted</option>
                  {PRODUCT_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <TextInput
                label="Description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="mt-4 w-full rounded-xl bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {busy ? 'Creating...' : 'Create Category'}
            </button>
          </form>
        ) : null}
      </div>
    </WorkspaceShell>
  );
}
