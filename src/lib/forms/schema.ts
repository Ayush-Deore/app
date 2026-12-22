import { z } from "zod";

export const FORM_FIELD_TYPES = [
  "text",
  "number",
  "date",
  "dropdown",
  "radio",
  "checkbox",
  "textarea",
  "image",
] as const;

export type FormFieldType = (typeof FORM_FIELD_TYPES)[number];

export const fieldValidationSchema = z
  .object({
    minLength: z.number().int().min(0).optional(),
    maxLength: z.number().int().min(1).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    pattern: z.string().optional(),
  })
  .optional();

export const formFieldSchema = z.object({
  key: z
    .string()
    .min(1)
    .max(60)
    .regex(/^[a-zA-Z][a-zA-Z0-9_]*$/, "Key must be alphanumeric/underscore"),
  label: z.string().min(1).max(120),
  type: z.enum(FORM_FIELD_TYPES),
  required: z.boolean().default(false),
  manufacturerLocked: z.boolean().default(false),
  visible: z.boolean().default(true),
  order: z.number().int().min(0),
  exportMapping: z.string().max(80).optional().nullable(),
  options: z.array(z.string().min(1)).optional(),
  validation: fieldValidationSchema,
});

export type FormFieldDefinition = z.infer<typeof formFieldSchema>;

export const formFieldsArraySchema = z
  .array(formFieldSchema)
  .min(1, "At least one field is required")
  .refine(
    (fields) => {
      const keys = new Set(fields.map((f) => f.key));
      return keys.size === fields.length;
    },
    { message: "Field keys must be unique within a template version" }
  );

export const clientFieldOverrideSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1).max(120).optional(),
  visible: z.boolean().optional(),
  required: z.boolean().optional(),
  order: z.number().int().min(0).optional(),
});

export type ClientFieldOverride = z.infer<typeof clientFieldOverrideSchema>;

export class FormLockViolationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FormLockViolationError";
  }
}

/**
 * Applies permitted client-level overrides (label, order, visibility, optionality)
 * while strictly enforcing manufacturerLocked field protections.
 */
export function applyClientOverrides(
  templateFields: FormFieldDefinition[],
  overrides: ClientFieldOverride[]
): FormFieldDefinition[] {
  const overrideByKey = new Map(overrides.map((o) => [o.key, o]));

  const merged = templateFields.map((field) => {
    const ov = overrideByKey.get(field.key);
    if (!ov) return { ...field };

    if (field.manufacturerLocked) {
      if (ov.visible === false && field.visible) {
        throw new FormLockViolationError(
          `Field "${field.key}" is manufacturer-locked and cannot be hidden`
        );
      }
      if (ov.required === false && field.required) {
        throw new FormLockViolationError(
          `Field "${field.key}" is manufacturer-locked and must remain required`
        );
      }
    }

    return {
      ...field,
      label: ov.label ?? field.label,
      visible: field.manufacturerLocked
        ? field.visible
        : (ov.visible ?? field.visible),
      required: field.manufacturerLocked
        ? field.required
        : (ov.required ?? field.required),
      order: ov.order ?? field.order,
    };
  });

  return merged.sort((a, b) => a.order - b.order);
}

/**
 * Validates submission answers against a frozen effectiveFields schema.
 */
export function validateFormAnswers(
  effectiveFields: FormFieldDefinition[],
  answers: Record<string, unknown>
): { valid: boolean; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  for (const field of effectiveFields) {
    if (!field.visible) continue;
    const raw = answers[field.key];
    const isEmpty =
      raw === undefined ||
      raw === null ||
      (typeof raw === "string" && raw.trim() === "");

    if (field.required) {
      if (field.type === "checkbox") {
        if (raw !== true) {
          errors[field.key] = `${field.label} must be checked`;
        }
        continue;
      }
      if (isEmpty) {
        errors[field.key] = `${field.label} is required`;
        continue;
      }
    } else if (isEmpty) {
      continue;
    }

    if (field.type === "number") {
      const num = typeof raw === "number" ? raw : Number(raw);
      if (Number.isNaN(num)) {
        errors[field.key] = `${field.label} must be a valid number`;
        continue;
      }
      if (field.validation?.min !== undefined && num < field.validation.min) {
        errors[field.key] = `${field.label} must be >= ${field.validation.min}`;
      }
      if (field.validation?.max !== undefined && num > field.validation.max) {
        errors[field.key] = `${field.label} must be <= ${field.validation.max}`;
      }
    } else if (field.type === "date") {
      const d = new Date(String(raw));
      if (Number.isNaN(d.getTime())) {
        errors[field.key] = `${field.label} must be a valid date`;
      }
    } else if (field.type === "dropdown" || field.type === "radio") {
      if (field.options && !field.options.includes(String(raw))) {
        errors[field.key] = `${field.label} has an invalid option`;
      }
    } else if (field.type === "checkbox") {
      if (typeof raw !== "boolean") {
        errors[field.key] = `${field.label} must be a boolean`;
      }
    } else if (field.type === "text" || field.type === "textarea") {
      const str = String(raw);
      if (
        field.validation?.minLength !== undefined &&
        str.length < field.validation.minLength
      ) {
        errors[field.key] =
          `${field.label} must be at least ${field.validation.minLength} characters`;
      }
      if (
        field.validation?.maxLength !== undefined &&
        str.length > field.validation.maxLength
      ) {
        errors[field.key] =
          `${field.label} must be at most ${field.validation.maxLength} characters`;
      }
      if (field.validation?.pattern) {
        const re = new RegExp(field.validation.pattern);
        if (!re.test(str)) {
          errors[field.key] = `${field.label} format is invalid`;
        }
      }
    }
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

