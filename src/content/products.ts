import { categories } from "./categories";
import type { Localized, Pastel } from "./types";

export type Product = {
  slug: string;
  category: string;
  name: Localized;
  description: Localized;
  /** Photo folder under public/images/products/. Its first photo is the card cover and all of them appear in the gallery. */
  album?: string;
  /** Starting price Nandy has confirmed, e.g. "$35" (shown as "Desde $35"). Leave null for "Precio a cotizar". */
  startingPrice: string | null;
  featured?: boolean;
  bg: Pastel;
  /** "whatsapp" asks about the product in chat; "custom" sends the visitor to the custom-cake form. */
  inquiry: "whatsapp" | "custom";
};

// TODO(Nandy): confirm descriptions and starting prices, and add more desserts as albums grow.
export const products: Product[] = [
  {
    // Album photos come from the bakery's Instagram (Dec 2025 – Oct 2026). Occasions in the description
    // are the ones those photos show.
    slug: "pasteles-personalizados",
    category: "cakes",
    name: { es: "Pasteles Personalizados", en: "Custom Cakes" },
    description: {
      es: "Decorados a tu gusto para cumpleaños, baby showers, graduaciones, bautizos y más.",
      en: "Decorated your way for birthdays, baby showers, graduations, baptisms and more.",
    },
    album: "Pasteles",
    startingPrice: null,
    bg: "lavender",
    inquiry: "custom",
  },
  {
    slug: "tres-leches",
    category: "cakes",
    name: { es: "Pastel de Tres Leches", en: "Tres Leches Cake" },
    description: {
      es: "Bizcocho esponjoso bañado en tres leches, con el relleno y la decoración que tú elijas. También en vasitos y cuadritos.",
      en: "Fluffy sponge cake soaked in three milks, with the filling and decoration of your choice. Also in cups and squares.",
    },
    album: "TresLeches",
    startingPrice: null,
    featured: true,
    bg: "pink",
    inquiry: "custom",
  },
  {
    // Regular menu item (confirmed by Nandy, 2026-12-28).
    slug: "volteado-de-pina",
    category: "cakes",
    name: { es: "Pastel Volteado de Piña", en: "Pineapple Upside-Down Cake" },
    description: {
      es: "Bizcocho suave con piña caramelizada y cerezas.",
      en: "Soft cake topped with caramelized pineapple and cherries.",
    },
    album: "VolteadoDePina",
    startingPrice: null,
    bg: "yellow",
    inquiry: "whatsapp",
  },
  {
    slug: "chocoflan",
    category: "chocoflan",
    name: { es: "Chocoflan", en: "Chocoflan" },
    description: {
      es: "Pastel de chocolate con una suave capa de flan.",
      en: "Chocolate cake with a smooth layer of flan.",
    },
    album: "Chocoflan",
    startingPrice: null,
    featured: true,
    bg: "yellow",
    inquiry: "whatsapp",
  },
  {
    slug: "mosaico-de-gelatina",
    category: "mosaico",
    name: { es: "Mosaico de Gelatina", en: "Mosaico de Gelatina" },
    description: {
      es: "Cubitos de gelatina de colores en una gelatina cremosa.",
      en: "Colorful gelatin cubes set in a creamy gelatin.",
    },
    album: "Mosaico",
    startingPrice: null,
    featured: true,
    bg: "blue",
    inquiry: "whatsapp",
  },
];

export const featuredProducts = products.filter((p) => p.featured);

/** Categories that currently have at least one product, in display order. */
export const activeCategories = categories
  .map((category) => ({
    ...category,
    products: products.filter((p) => p.category === category.id),
  }))
  .filter((c) => c.products.length > 0);

const OTHER = "other-desserts";

/**
 * Sections of the menu page. A category with two or more desserts gets its own section; categories with a
 * single dessert share one "Otros Postres" section at the end, so no heading just repeats the one card
 * under it ("Chocoflan" above the Chocoflan card). Empty when no category has two desserts yet: the menu
 * is then one grid without headings.
 */
export const menuSections = (() => {
  const multi = activeCategories.filter((c) => c.products.length > 1);
  const singles = activeCategories.filter((c) => c.products.length === 1).flatMap((c) => c.products);
  if (!multi.length || !singles.length) return multi;
  const other = categories.find((c) => c.id === OTHER) ?? activeCategories[0];
  const otherProducts = multi.find((c) => c.id === OTHER)?.products ?? [];
  return [
    ...multi.filter((c) => c.id !== OTHER),
    { ...other, id: OTHER, products: [...otherProducts, ...singles] },
  ];
})();
