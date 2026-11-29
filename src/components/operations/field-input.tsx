'use client';

import { Field, Input, Select, Textarea, Checkbox } from '@/components/ui/form';
import { MultiSelect } from '@/components/ui/multi-select';
import type { FieldDef } from '@/lib/api-registry';

export function FieldInput({
  field,
  value,
  error,
  onChange,
  disabled,
}: {
  field: FieldDef;
  value: string | boolean | undefined;
  error?: string;
  onChange: (value: string | boolean) => void;
  disabled?: boolean;
}) {
  const id = `field-${field.name}`;

  if (field.type === 'boolean') {
    return <Checkbox label={field.label} description={field.help} checked={value === true} onChange={(e) => onChange(e.target.checked)} disabled={disabled} />;
  }

  const required = field.required && (field.emptyBehavior ?? 'omit') === 'omit';
  const common = {
    id,
    disabled,
    invalid: !!error,
    placeholder: field.placeholder,
    value: typeof value === 'string' ? value : '',
  };

  let control: React.ReactNode;
  switch (field.type) {
    case 'integer':
    case 'number':
      control = (
        <Input
          {...common}
          type="number"
          inputMode={field.type === 'integer' ? 'numeric' : 'decimal'}
          min={field.min}
          max={field.max}
          step={field.step ?? (field.type === 'integer' ? 1 : 'any')}
          onChange={(e) => onChange(e.target.value)}
        />
      );
      break;
    case 'textarea':
    case 'string-list':
      control = <Textarea {...common} rows={field.type === 'string-list' ? 2 : 4} onChange={(e) => onChange(e.target.value)} />;
      break;
    case 'multi-select':
      control = (
        <MultiSelect
          {...common}
          options={field.options ?? []}
          allowCustom={field.allowCustom}
          storageKey={field.allowCustom ? `sitecore-apis:custom-options:${field.name}` : undefined}
          onChange={onChange}
        />
      );
      break;
    case 'select':
      control = (
        <Select {...common} onChange={(e) => onChange(e.target.value)}>
          {!required && <option value="">—</option>}
          {field.options?.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </Select>
      );
      break;
    default:
      control = (
        <Input
          {...common}
          type="text"
          maxLength={field.maxLength}
          spellCheck={false}
          className={field.type === 'guid' ? 'font-mono' : undefined}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }

  return (
    <Field label={field.label} htmlFor={id} required={required} help={field.help} error={error}>
      {control}
    </Field>
  );
}
