import { beforeAll, describe, expect, it } from "vitest";
import stylesheet from "../app.css?raw";

/**
 * How a text field is drawn.
 *
 * Tailwind's reset strips padding, border and background from every form
 * control, so a control the stylesheet forgets is not merely unstyled — it is
 * an invisible box whose caret sits underneath the focus ring, which is drawn
 * two pixels inside the border. That is how every textarea in the application
 * shipped, and nothing caught it, because the fields around them looked
 * right.
 *
 * There is no component to mount: the rule is global and most of the controls
 * it draws are written as bare elements. So the stylesheet is applied to bare
 * elements here too, and the question is put to the rendered control rather
 * than to the text of the rule.
 */

/** The controls that have to be drawn as fields, as they appear in the markup. */
const fields = {
  textarea: "<textarea></textarea>",
  input: "<input />",
  "input[type=text]": '<input type="text" />',
  select: "<select></select>",
};

const drawn: Record<string, CSSStyleDeclaration> = {};
const spent: Record<string, CSSStyleDeclaration> = {};

beforeAll(() => {
  const style = document.createElement("style");
  style.textContent = stylesheet;
  document.head.appendChild(style);

  for (const [name, markup] of Object.entries(fields)) {
    document.body.insertAdjacentHTML("beforeend", markup);
    const element = document.body.lastElementChild as HTMLElement;
    drawn[name] = getComputedStyle(element);

    document.body.insertAdjacentHTML("beforeend", markup);
    const off = document.body.lastElementChild as HTMLElement;
    off.setAttribute("disabled", "");
    spent[name] = getComputedStyle(off);
  }
});

/** A length as the stylesheet writes it, in pixels at the unscaled root size. */
function px(length: string): number {
  const rem = length.match(/^([\d.]+)rem$/);
  return rem ? Number.parseFloat(rem[1]) * 16 : Number.parseFloat(length);
}

/** The rule for a selector, from the stylesheet as the browser parsed it. */
function ruleFor(selector: string): CSSStyleRule {
  const sheet = document.styleSheets[document.styleSheets.length - 1];
  const rule = [...sheet.cssRules].find(
    (r): r is CSSStyleRule =>
      r instanceof CSSStyleRule &&
      r.selectorText
        .split(",")
        .map((one) => one.trim())
        .includes(selector),
  );
  expect(rule, `nothing in app.css sets ${selector}`).toBeDefined();
  return rule!;
}

/** How far into the control the focus ring reaches. */
function ring(): number {
  const rule = ruleFor(":focus-visible");
  // Drawn inward, so the offset is negative and the ring covers the first
  // width-plus-offset pixels of the control.
  const width = px(rule.style.outlineWidth || "2px");
  return width - px(rule.style.outlineOffset || "0px");
}

describe("a text field", () => {
  it("is drawn as a field, textarea included", () => {
    // Against the plain input: it is the one that was always right, and the
    // one a textarea usually sits directly underneath in these forms.
    const input = drawn["input"];
    expect(input.backgroundColor, "the input rule itself is gone").not.toBe("");

    for (const name of Object.keys(fields)) {
      for (const property of [
        "backgroundColor",
        "color",
        "borderRadius",
        "fontSize",
      ] as const) {
        expect(drawn[name][property], `${name} ${property}`).toBe(
          input[property],
        );
      }
    }
  });

  it("goes faint when it is disabled", () => {
    // The capture field disables itself while a note is being written to
    // disk. A field that says nothing while it is refusing input is a field
    // people type into twice.
    for (const name of Object.keys(fields)) {
      expect(spent[name].color, `${name} disabled`).toBe(
        "var(--color-chalk-faint)",
      );
      expect(spent[name].color).not.toBe(drawn[name].color);
    }
  });

  it("tells a placeholder apart from a value", () => {
    // Pseudo-elements are past what jsdom will compute, so this asks the
    // parsed rule instead. It is here because joining the shared rule is
    // exactly the kind of change that could have taken the italic away.
    const placeholder = ruleFor("textarea::placeholder");
    expect(placeholder.style.fontStyle).toBe("italic");
    expect(placeholder.selectorText).toContain("input::placeholder");
  });

  it("keeps the caret clear of the focus ring", () => {
    const covered = ring();
    expect(covered).toBeGreaterThan(0);

    for (const name of Object.keys(fields)) {
      // The caret sits at the inline edge of the content box, so this is the
      // gap between it and the ring. Vertical padding only has to exist.
      expect(
        px(drawn[name].paddingLeft),
        `${name} padding-left`,
      ).toBeGreaterThan(covered);
      expect(px(drawn[name].paddingTop), `${name} padding-top`).toBeGreaterThan(
        0,
      );
    }
  });
});
