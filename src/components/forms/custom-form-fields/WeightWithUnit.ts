import { h } from 'preact';
import { useState, useEffect, useCallback } from 'preact/hooks';
import { createSecureToken } from '../../../lib/idUtils';

// SVG Icon representing weight / scale with unit
const WeightIconSvg = () => {
  return h('svg', {
    width: '16',
    height: '16',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: '2',
    strokeLinecap: 'round',
    strokeLinejoin: 'round'
  }, [
    h('circle', { cx: '12', cy: '5', r: '3' }),
    h('path', { d: 'M6.5 8a2 2 0 0 0-1.9 1.4l-2.4 7.2A2 2 0 0 0 4.1 19h15.8a2 2 0 0 0 1.9-2.4l-2.4-7.2A2 2 0 0 0 17.5 8z' }),
    h('path', { d: 'M10 13h4' })
  ]);
};

export function WeightWithUnitField(props: any) {
  const {
    disabled = false,
    readonly = false,
    value,
    onChange,
    field = {},
    domId = `fjs-weight-${createSecureToken(7)}`,
    errors = []
  } = props;

  const {
    label = 'Weight with Unit',
    description,
    validate = {},
    defaultUnit = 'KG',
    unitOptions = ['KG', 'LBS', 'MT'],
    placeholder = 'e.g. 1500'
  } = field;

  const { required = false, min, max } = validate;

  // Parse incoming value safely
  const parseVal = (v: any) => {
    if (v === null || v === undefined) {
      return { value: '', unit: defaultUnit || 'KG' };
    }
    if (typeof v === 'object') {
      return {
        value: v.value !== null && v.value !== undefined ? v.value : '',
        unit: v.unit || defaultUnit || 'KG'
      };
    }
    if (typeof v === 'number') {
      return { value: v, unit: defaultUnit || 'KG' };
    }
    if (typeof v === 'string') {
      try {
        const parsed = JSON.parse(v);
        if (typeof parsed === 'object' && parsed !== null) {
          return {
            value: parsed.value !== null && parsed.value !== undefined ? parsed.value : '',
            unit: parsed.unit || defaultUnit || 'KG'
          };
        }
      } catch (e) {}
      const parts = v.trim().split(/\s+/);
      if (parts.length >= 2 && !isNaN(Number(parts[0]))) {
        return { value: Number(parts[0]), unit: parts[1].toUpperCase() };
      }
      if (!isNaN(Number(v)) && v !== '') {
        return { value: Number(v), unit: defaultUnit || 'KG' };
      }
    }
    return { value: '', unit: defaultUnit || 'KG' };
  };

  const [state, setState] = useState(() => parseVal(value));

  useEffect(() => {
    setState(prev => {
      const next = parseVal(value);
      if (prev.value === next.value && prev.unit === next.unit) {
        return prev;
      }
      return next;
    });
  }, [value, defaultUnit]);

  const emitChange = useCallback((newWeight: any, newUnit: string) => {
    if (!onChange) return;
    const num = (newWeight === '' || newWeight === null || isNaN(Number(newWeight))) ? null : Number(newWeight);
    const finalVal = num === null ? null : { value: num, unit: newUnit };
    onChange({
      field,
      value: finalVal
    });
  }, [field, onChange]);

  const handleWeightInput = (e: any) => {
    const val = e.target.value;
    setState(prev => ({ ...prev, value: val }));
    emitChange(val, state.unit);
  };

  const handleUnitChange = (e: any) => {
    const unit = e.target.value;
    setState(prev => ({ ...prev, unit }));
    emitChange(state.value, unit);
  };

  const normalizedOptions = Array.isArray(unitOptions)
    ? unitOptions.map((opt: any) => typeof opt === 'string' ? { label: opt, value: opt } : opt)
    : [
        { label: 'KG', value: 'KG' },
        { label: 'LBS', value: 'LBS' },
        { label: 'MT', value: 'MT' }
      ];

  const hasErrors = errors && errors.length > 0;
  const descriptionId = `${domId}-description`;
  const errorId = `${domId}-error`;

  return h('div', {
    class: `fjs-form-field fjs-form-field-weightWithUnit ${disabled ? 'fjs-disabled' : ''} ${readonly ? 'fjs-readonly' : ''} ${hasErrors ? 'fjs-has-errors' : ''}`,
    id: `container-${domId}`
  }, [
    // Field Label
    label && h('label', {
      class: 'fjs-form-field-label block text-xs font-semibold text-gray-700 dark:text-gray-200 mb-1 flex items-center justify-between',
      for: domId
    }, [
      h('span', { class: 'flex items-center gap-1' }, [
        h('span', null, label),
        required && h('span', { class: 'fjs-asterisk text-red-500 font-bold ml-0.5' }, '*')
      ]),
      h('span', {
        class: 'text-[9px] font-semibold text-orange-600 bg-orange-50 border border-orange-200 px-1.5 py-0.2 rounded uppercase tracking-wider'
      }, 'Weight + Unit')
    ]),

    // Input Group: Number input + Unit select
    h('div', {
      class: `fjs-input-group flex items-stretch border rounded shadow-xs transition-colors overflow-hidden ${
        hasErrors 
          ? 'border-red-400 focus-within:ring-2 focus-within:ring-red-400' 
          : 'border-gray-300 focus-within:border-orange-500 focus-within:ring-2 focus-within:ring-orange-200'
      } ${disabled ? 'bg-gray-100 opacity-60' : 'bg-white'}`
    }, [
      // Number input
      h('input', {
        type: 'number',
        id: domId,
        class: 'fjs-input flex-1 px-3 py-1.5 text-sm text-gray-900 bg-transparent border-0 focus:outline-none focus:ring-0 min-w-0',
        placeholder: placeholder || '0.00',
        min: min !== undefined ? min : undefined,
        max: max !== undefined ? max : undefined,
        step: 'any',
        disabled: disabled,
        readOnly: readonly,
        value: state.value,
        onInput: handleWeightInput,
        required: required
      }),

      // Unit selector dropdown
      h('div', {
        class: 'flex items-center border-l border-gray-200 bg-gray-50'
      }, [
        h('select', {
          class: 'fjs-unit-select text-xs font-semibold text-gray-700 bg-transparent border-0 py-1.5 pl-2 pr-6 cursor-pointer focus:outline-none focus:ring-0 hover:bg-gray-100 transition-colors',
          disabled: disabled || readonly,
          value: state.unit,
          onChange: handleUnitChange
        }, normalizedOptions.map((opt: any) =>
          h('option', { value: opt.value, class: 'text-gray-800 bg-white' }, opt.label || opt.value)
        ))
      ])
    ]),

    // Description text
    description && h('div', {
      id: descriptionId,
      class: 'fjs-form-field-description text-xs text-gray-500 mt-1'
    }, description),

    // Errors list
    hasErrors && h('div', {
      id: errorId,
      class: 'fjs-form-field-error text-xs text-red-600 mt-1 font-medium'
    }, [
      h('ul', { class: 'list-disc pl-4' }, errors.map((err: any) => h('li', null, err)))
    ])
  ]);
}

// Config specification for form-js palette and instantiation
(WeightWithUnitField as any).config = {
  type: 'weightWithUnit',
  name: 'Weight with Unit',
  label: 'Weight with Unit',
  group: 'basic-input',
  keyed: true,
  icon: WeightIconSvg,
  emptyValue: null,
  sanitizeValue: ({ value }: any) => {
    if (value === null || value === undefined) return null;
    if (typeof value === 'object') {
      if (value.value === null || value.value === undefined || value.value === '') return null;
      return {
        value: Number(value.value),
        unit: value.unit || 'KG'
      };
    }
    if (typeof value === 'number') {
      return { value, unit: 'KG' };
    }
    return null;
  },
  create: (options: any = {}) => ({
    label: 'Cargo Weight',
    key: 'cargoWeight',
    type: 'weightWithUnit',
    defaultUnit: 'KG',
    unitOptions: [
      { label: 'KG (Kilograms)', value: 'KG' },
      { label: 'LBS (Pounds)', value: 'LBS' },
      { label: 'MT (Metric Tons)', value: 'MT' }
    ],
    validate: {
      required: true,
      min: 1
    },
    ...options
  }),
  propertiesPanelEntries: [
    'id',
    'key',
    'label',
    'description',
    'disabled',
    'readonly',
    'required'
  ]
};

// Extension class for form-js dependency injection
export class CustomFormFieldsExtension {
  static $inject = ['formFields'];
  constructor(formFields: any) {
    formFields.register('weightWithUnit', WeightWithUnitField);
  }
}

// Module definition to be passed in additionalModules
export const customFormFieldsModule = {
  __init__: ['customFormFieldsExtension'],
  customFormFieldsExtension: ['type', CustomFormFieldsExtension]
};
