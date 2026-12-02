'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ROLE_SCOPES, RoleFormInput, roleFormSchema } from '@optica/validators';
import { CheckSquare, Loader2, Save, Search, Shield, Square } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { PermissionCatalogueResponse } from '@/lib/rbac-api';

interface RoleEditorFormProps {
  catalogue: PermissionCatalogueResponse;
  defaultValues?: Partial<RoleFormInput>;
  isEditing?: boolean;
  isSystemRole?: boolean;
  submitLabel: string;
  isSubmitting: boolean;
  errorMessage: string | null;
  onSubmit: (values: RoleFormInput) => void;
  onCancel: () => void;
}

export function RoleEditorForm({
  catalogue,
  defaultValues,
  isEditing = false,
  isSystemRole = false,
  submitLabel,
  isSubmitting,
  errorMessage,
  onSubmit,
  onCancel,
}: RoleEditorFormProps) {
  const [search, setSearch] = useState('');

  const {
    register,
    handleSubmit,
    setValue,
    control,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(roleFormSchema),
    defaultValues: {
      code: defaultValues?.code ?? '',
      name: defaultValues?.name ?? '',
      description: defaultValues?.description ?? '',
      scope: defaultValues?.scope ?? 'BRANCH',
      permissionKeys: defaultValues?.permissionKeys ?? [],
    },
  });

  const watchedPermissions = useWatch({ control, name: 'permissionKeys' });
  const selectedPermissions = useMemo(
    () => watchedPermissions ?? [],
    [watchedPermissions],
  );
  const selectedSet = useMemo(
    () => new Set(selectedPermissions),
    [selectedPermissions],
  );

  const filteredModules = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalogue.modules;
    return catalogue.modules
      .map((mod) => ({
        ...mod,
        permissions: mod.permissions.filter(
          (p) =>
            p.label.toLowerCase().includes(q) ||
            p.key.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            mod.moduleLabel.toLowerCase().includes(q),
        ),
      }))
      .filter((mod) => mod.permissions.length > 0);
  }, [catalogue.modules, search]);

  const togglePermission = (key: string) => {
    const next = selectedSet.has(key)
      ? selectedPermissions.filter((k) => k !== key)
      : [...selectedPermissions, key];
    setValue('permissionKeys', next, { shouldValidate: true });
  };

  const selectAllInModule = (keys: string[]) => {
    const next = Array.from(new Set([...selectedPermissions, ...keys]));
    setValue('permissionKeys', next, { shouldValidate: true });
  };

  const clearModule = (keys: string[]) => {
    const removeSet = new Set(keys);
    const next = selectedPermissions.filter((k) => !removeSet.has(k));
    setValue('permissionKeys', next, { shouldValidate: true });
  };

  const applyTemplate = (templateCode: string) => {
    const tpl = catalogue.recommendedTemplates.find(
      (t) => t.code === templateCode,
    );
    if (!tpl) return;
    if (!isEditing) {
      setValue('code', tpl.code, { shouldValidate: true });
      setValue('name', tpl.name, { shouldValidate: true });
      setValue('description', tpl.description);
      setValue('scope', tpl.scope);
    }
    setValue('permissionKeys', [...tpl.permissions], { shouldValidate: true });
  };

  return (
    <form
      onSubmit={handleSubmit((values) => onSubmit(values))}
      className="space-y-6"
    >
      {errorMessage ? <FormAlert variant="error" message={errorMessage} /> : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-4 h-fit">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#0f2942]" />
            <h2 className="text-sm font-semibold text-slate-900">
              Role Summary
            </h2>
          </div>

          {!isEditing && catalogue.recommendedTemplates.length > 0 ? (
            <div className="space-y-1.5">
              <label
                htmlFor="templateSelect"
                className="block text-xs font-medium text-slate-700"
              >
                Optional starter template
              </label>
              <select
                id="templateSelect"
                defaultValue=""
                onChange={(e) => {
                  if (e.target.value) applyTemplate(e.target.value);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
              >
                <option value="">Start from blank custom role</option>
                {catalogue.recommendedTemplates.map((tpl) => (
                  <option key={tpl.code} value={tpl.code}>
                    {tpl.name} ({tpl.scope})
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <TextInput
            label="Role code *"
            placeholder="CASHIER"
            disabled={isEditing}
            error={errors.code?.message}
            {...register('code')}
          />

          <TextInput
            label="Role name *"
            placeholder="Cashier"
            error={errors.name?.message}
            {...register('name')}
          />

          <div className="space-y-1.5">
            <label
              htmlFor="roleScope"
              className="block text-xs font-medium text-slate-700"
            >
              Role scope *
            </label>
            <select
              id="roleScope"
              disabled={isSystemRole}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50"
              {...register('scope')}
            >
              {ROLE_SCOPES.map((sc) => (
                <option key={sc} value={sc}>
                  {sc === 'ORGANIZATION'
                    ? 'Organization-wide'
                    : 'Branch-specific'}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="roleDesc"
              className="block text-xs font-medium text-slate-700"
            >
              Description
            </label>
            <textarea
              id="roleDesc"
              rows={3}
              placeholder="Describe the duties covered by this role"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-[#0f2942] focus:outline-none"
              {...register('description')}
            />
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
            <p className="font-medium text-slate-900">
              Selected permissions: {selectedPermissions.length}
            </p>
            {errors.permissionKeys?.message ? (
              <p className="mt-1 text-red-600">
                {errors.permissionKeys.message}
              </p>
            ) : (
              <p className="mt-1 text-slate-500">
                Combine multiple roles per employee for mixed responsibilities.
              </p>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2942] px-4 py-2 text-xs font-medium text-white hover:bg-[#1e3a5f] disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>{submitLabel}</span>
            </button>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs lg:col-span-2 space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Permission Matrix
              </h2>
              <p className="text-xs text-slate-500">
                Select granular module permissions granted by this role
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search permissions..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-[#0f2942] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-4">
            {filteredModules.map((mod) => {
              const moduleKeys = mod.permissions.map((p) => p.key);
              const selectedCount = moduleKeys.filter((k) =>
                selectedSet.has(k),
              ).length;

              return (
                <div
                  key={mod.moduleKey}
                  className="rounded-lg border border-slate-200 overflow-hidden"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                    <div>
                      <h3 className="text-xs font-semibold text-slate-900">
                        {mod.moduleLabel}
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        {selectedCount} / {moduleKeys.length} selected
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => selectAllInModule(moduleKeys)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <CheckSquare className="h-3 w-3" />
                        <span>Select all</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => clearModule(moduleKeys)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                      >
                        <Square className="h-3 w-3" />
                        <span>Clear</span>
                      </button>
                    </div>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {mod.permissions.map((perm) => {
                      const checked = selectedSet.has(perm.key);
                      return (
                        <label
                          key={perm.key}
                          className="flex items-start gap-3 px-4 py-2.5 text-xs hover:bg-slate-50/60 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePermission(perm.key)}
                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0f2942]"
                          />
                          <div className="flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-slate-900">
                                {perm.label}
                              </span>
                              <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                                {perm.key}
                              </code>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                                {perm.scope}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {perm.description}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </form>
  );
}
