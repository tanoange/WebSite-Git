export type CategoryId =
  | "classiche"
  | "rosse"
  | "bianche"
  | "special"
  | "fritte"
  | "calzoni"
  | "panuozzi"
  | "sfizi"
  | "bevande";

export type MenuCategory = {
  id: CategoryId;
  label: string;
  note: string;
  icon: string;
};

export type MenuItem = {
  id: string;
  category: CategoryId;
  name: string;
  price: number;
  priceFrom?: boolean;
};

export const CATEGORIES: MenuCategory[] = [
  { id: "classiche", label: "Pizze Classiche", note: "Impasto napoletano, forno a legna", icon: "🍕" },
  { id: "rosse", label: "Le Rosse", note: "Pomodoro del Piennolo e condimenti decisi", icon: "🍅" },
  { id: "bianche", label: "Le Bianche", note: "Senza pomodoro, solo bontà", icon: "🧄" },
  { id: "special", label: "O'Piennolo Special", note: "Le firme della casa", icon: "⭐" },
  { id: "fritte", label: "Pizze Fritte", note: "Fritte in olio, come a Napoli", icon: "🥟" },
  { id: "calzoni", label: "Calzoni", note: "Ripieni e filanti", icon: "🌙" },
  { id: "panuozzi", label: "Panuozzi", note: "Pane pizza farcito al momento", icon: "🥖" },
  { id: "sfizi", label: "Sfizi & Dolcissimi", note: "Da dividere... o no", icon: "🧀" },
  { id: "bevande", label: "Bevande & Birre", note: "Fredde, pronte alla consegna", icon: "🥤" },
];

export const MENU: MenuItem[] = [
  // Pizze Classiche
  { id: "classiche-marinara", category: "classiche", name: "Marinara", price: 5.5 },
  { id: "classiche-margherita", category: "classiche", name: "Margherita", price: 6.5 },
  { id: "classiche-napoli", category: "classiche", name: "Napoli", price: 8 },
  { id: "classiche-diavola", category: "classiche", name: "Diavola", price: 8 },
  { id: "classiche-siciliana", category: "classiche", name: "Siciliana", price: 8 },
  { id: "classiche-4-formaggi", category: "classiche", name: "4 Formaggi", price: 8.5 },
  { id: "classiche-ortolana", category: "classiche", name: "Ortolana", price: 8.5 },
  { id: "classiche-calabrese", category: "classiche", name: "Calabrese", price: 8.5 },
  { id: "classiche-casertana", category: "classiche", name: "Casertana", price: 9 },
  { id: "classiche-4-stagioni", category: "classiche", name: "4 Stagioni", price: 9 },
  { id: "classiche-capricciosa", category: "classiche", name: "Capricciosa", price: 9 },
  { id: "classiche-tropea", category: "classiche", name: "Tropea", price: 9 },
  { id: "classiche-mezza-luna", category: "classiche", name: "Mezza Luna", price: 9 },
  { id: "classiche-dop", category: "classiche", name: "DOP", price: 9.5 },

  // Le Rosse
  { id: "rosse-simpatia", category: "rosse", name: "Simpatia", price: 8.5 },
  { id: "rosse-pulcinella", category: "rosse", name: "Pulcinella", price: 8.5 },
  { id: "rosse-romana", category: "rosse", name: "Romana", price: 8.5 },
  { id: "rosse-tirolese", category: "rosse", name: "Tirolese", price: 9 },
  { id: "rosse-americana", category: "rosse", name: "Americana", price: 9.5 },
  { id: "rosse-giuda", category: "rosse", name: "Giuda", price: 11 },

  // Le Bianche
  { id: "bianche-colorata", category: "bianche", name: "Colorata", price: 10 },
  { id: "bianche-scarola", category: "bianche", name: "Scarola", price: 10 },
  { id: "bianche-porcina", category: "bianche", name: "Porcina", price: 10 },
  { id: "bianche-estiva", category: "bianche", name: "Estiva", price: 10 },
  { id: "bianche-sissi", category: "bianche", name: "Sissi", price: 12 },

  // O'Piennolo Special
  { id: "special-la-crocche", category: "special", name: "La Crocche", price: 10 },
  { id: "special-parmigiana", category: "special", name: "Parmigiana", price: 10.5 },
  { id: "special-capello-di-antonio", category: "special", name: "Capello di Antonio", price: 11 },
  { id: "special-bologna", category: "special", name: "Bologna", price: 11.5 },
  { id: "special-ariccia", category: "special", name: "Ariccia", price: 12 },
  { id: "special-opiennolo-special", category: "special", name: "O'Piennolo Special", price: 12 },
  { id: "special-opiennolo-giallo", category: "special", name: "O'Piennolo Giallo Special", price: 12 },
  { id: "special-la-bufalina", category: "special", name: "La bufalina", price: 14 },
  { id: "special-la-stella", category: "special", name: "La stella", price: 14 },

  // Pizze Fritte
  { id: "fritte-napoletana", category: "fritte", name: "Napoletana", price: 11 },
  { id: "fritte-friariella", category: "fritte", name: "Friariella", price: 11 },
  { id: "fritte-pistacchiosa", category: "fritte", name: "Pistacchiosa", price: 12 },
  { id: "fritte-opiennolo", category: "fritte", name: "O'Piennolo", price: 12 },
  { id: "fritte-scarola", category: "fritte", name: "Scarola", price: 12 },

  // Calzoni
  { id: "calzoni-scarola", category: "calzoni", name: "Calzone la Scarola", price: 10 },
  { id: "calzoni-casereccio", category: "calzoni", name: "Calzone Casereccio", price: 10 },
  { id: "calzoni-porchetta-igp", category: "calzoni", name: "Calzone porchetta Igp", price: 10 },

  // Panuozzi
  { id: "panuozzi-il-bologna", category: "panuozzi", name: "Panuozzo Il Bologna", price: 10 },
  { id: "panuozzi-tropea", category: "panuozzi", name: "Panuozzo Tropea", price: 10 },
  { id: "panuozzi-contadino", category: "panuozzi", name: "Panuozzo Contadino", price: 10 },
  { id: "panuozzi-il-calabro", category: "panuozzi", name: "Panuozzo Il Calabro", price: 10 },
  { id: "panuozzi-parma", category: "panuozzi", name: "Panuozzo Parma", price: 10 },

  // Sfizi & Dolcissimi
  { id: "sfizi-montanarine", category: "sfizi", name: "Montanarine - Grande", price: 4 },
  { id: "sfizi-crocche", category: "sfizi", name: "Crocchè di Patate - Grande", price: 4 },
  { id: "sfizi-patatine", category: "sfizi", name: "Patatine Fritte - Grande", price: 4 },
  { id: "sfizi-nutellosa", category: "sfizi", name: "Nutellosa", price: 7 },
  { id: "sfizi-angioletti", category: "sfizi", name: "Angioletti", price: 7 },

  // Bevande & Birre
  { id: "bevande-acqua-naturale", category: "bevande", name: "Acqua Naturale (50cl)", price: 2 },
  { id: "bevande-acqua-frizzante", category: "bevande", name: "Acqua Frizzante (50cl)", price: 2 },
  { id: "bevande-coca-cola", category: "bevande", name: "Coca-Cola Original Taste Can (33cl)", price: 3 },
  { id: "bevande-coca-zero", category: "bevande", name: "Coca-Cola Zero Zuccheri Can (33cl)", price: 3 },
  { id: "bevande-fanta", category: "bevande", name: "Fanta Original Sleek (33cl)", price: 3 },
  { id: "bevande-sprite", category: "bevande", name: "Sprite Can Sleek (33cl)", price: 3 },
  { id: "bevande-bibita", category: "bevande", name: "Bibita 33cl", price: 3, priceFrom: true },
  { id: "bevande-birra", category: "bevande", name: "Birra 33cl", price: 4, priceFrom: true },
];

export const MENU_BY_ID: Record<string, MenuItem> = Object.fromEntries(
  MENU.map((item) => [item.id, item]),
);

export function formatEuro(value: number): string {
  return new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
  }).format(value);
}

export function formatPrice(item: Pick<MenuItem, "price" | "priceFrom">): string {
  return `${item.priceFrom ? "da " : ""}${formatEuro(item.price)}`;
}
