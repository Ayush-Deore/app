import { describe, expect, it } from "vitest";
import {
  applyClientOverrides,
  FormFieldDefinition,
  FormLockViolationError,
  validateFormAnswers,
} from "@/lib/forms/schema";

const baseFields: FormFieldDefinition[] = [
  {
    key: "fullName",
    label: "Student Full Name",
    type: "text",
    required: true,
    manufacturerLocked: true,
    visible: true,
    order: 0,
    exportMapping: "STUDENT_NAME",
  },
  {
    key: "bloodGroup",
    label: "Blood Group",
    type: "dropdown",
    required: false,
    manufacturerLocked: false,
    visible: true,
    order: 1,
    options: ["A+", "B+", "O+", "AB+"],
  },
  {
    key: "studentPhoto",
    label: "ID Photo",
    type: "image",
    required: true,
    manufacturerLocked: true,
    visible: true,
    order: 2,
  },
];

describe("form schema & manufacturer lock rules", () => {
  it("prevents client overrides from hiding or un-requiring manufacturerLocked fields", () => {
    expect(() =>
      applyClientOverrides(baseFields, [{ key: "fullName", required: false }])
    ).toThrow(FormLockViolationError);

    expect(() =>
      applyClientOverrides(baseFields, [{ key: "studentPhoto", visible: false }])
    ).toThrow(FormLockViolationError);
  });

  it("permits client label/order/optionality overrides on unlocked fields", () => {
    const merged = applyClientOverrides(baseFields, [
      { key: "bloodGroup", label: "Blood Type", required: true, order: 0 },
      { key: "fullName", order: 1 },
    ]);
    expect(merged[0].key).toBe("bloodGroup");
    expect(merged[0].label).toBe("Blood Type");
    expect(merged[0].required).toBe(true);
    expect(merged[1].key).toBe("fullName");
  });

  it("validates answers against frozen effectiveFields", () => {
    const bad = validateFormAnswers(baseFields, {
      fullName: "",
      bloodGroup: "INVALID",
    });
    expect(bad.valid).toBe(false);
    expect(bad.errors.fullName).toBeDefined();
    expect(bad.errors.bloodGroup).toBeDefined();
    expect(bad.errors.studentPhoto).toBeDefined();

    const ok = validateFormAnswers(baseFields, {
      fullName: "Aarav Sharma",
      bloodGroup: "O+",
      studentPhoto: "media/stu-1.jpg",
    });
    expect(ok.valid).toBe(true);
  });
});

