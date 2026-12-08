import { sortAlphabeticallyBy } from "../utils/sortAlphabetically";

export const REGIONS = [
  {
    nom: "Guadeloupe",
    code: "01",
  },
  {
    nom: "Martinique",
    code: "02",
  },
  {
    nom: "Guyane",
    code: "03",
  },
  {
    nom: "La Réunion",
    code: "04",
  },
  {
    nom: "Mayotte",
    code: "06",
  },
  {
    nom: "Île-de-France",
    code: "11",
  },
  {
    nom: "Centre-Val de Loire",
    code: "24",
  },
  {
    nom: "Bourgogne-Franche-Comté",
    code: "27",
  },
  {
    nom: "Normandie",
    code: "28",
  },
  {
    nom: "Hauts-de-France",
    code: "32",
  },
  {
    nom: "Grand Est",
    code: "44",
  },
  {
    nom: "Pays de la Loire",
    code: "52",
  },
  {
    nom: "Bretagne",
    code: "53",
  },
  {
    nom: "Nouvelle-Aquitaine",
    code: "75",
  },
  {
    nom: "Occitanie",
    code: "76",
  },
  {
    nom: "Auvergne-Rhône-Alpes",
    code: "84",
  },
  {
    nom: "Provence-Alpes-Côte d'Azur",
    code: "93",
  },
  {
    nom: "Corse",
    code: "94",
  },
  { code: "978", nom: "Saint-Martin" },
  { code: "977", nom: "Saint-Barthélemy" },
  { code: "975", nom: "Saint-Pierre-et-Miquelon" },
  { code: "984", nom: "Terres australes et antarctiques françaises" },
  { code: "986", nom: "Wallis et Futuna" },
  { code: "987", nom: "Polynésie française" },
  { code: "988", nom: "Nouvelle-Calédonie" },
  { code: "989", nom: "Île de Clipperton" },
] as const;

type IRegions = typeof REGIONS;
export type IRegion = IRegions[number];
export type IRegionCode = IRegion["code"];

export const REGIONS_BY_CODE: Record<IRegionCode, IRegion> = REGIONS.reduce<Record<IRegionCode, IRegion>>(
  (acc, region) => {
    acc[region.code] = region;
    return acc;
  },
  {} as Record<IRegionCode, IRegion>
);

export type IAcademie = {
  code: string;
  nom: string;
  id: string;
};

export const DEPARTEMENTS = [
  {
    nom: "Ain",
    code: "01",
    region: {
      code: "84",
      nom: "Auvergne-Rhône-Alpes",
    },
    academie: {
      code: "10",
      nom: "Lyon",
    },
  },
  {
    nom: "Aisne",
    code: "02",
    region: {
      code: "32",
      nom: "Hauts-de-France",
    },
    academie: {
      code: "20",
      nom: "Amiens",
    },
  },
  {
    nom: "Allier",
    code: "03",
    region: {
      code: "84",
      nom: "Auvergne-Rhône-Alpes",
    },
    academie: {
      code: "06",
      nom: "Clermont-Ferrand",
    },
  },
  {
    nom: "Alpes-de-Haute-Provence",
    code: "04",
    region: {
      code: "93",
      nom: "Provence-Alpes-Côte d'Azur",
    },
    academie: {
      code: "02",
      nom: "Aix-Marseille",
    },
  },
  {
    nom: "Hautes-Alpes",
    code: "05",
    region: {
      code: "93",
      nom: "Provence-Alpes-Côte d'Azur",
    },
    academie: {
      code: "02",
      nom: "Aix-Marseille",
    },
  },
  {
    nom: "Alpes-Maritimes",
    code: "06",
    region: {
      code: "93",
      nom: "Provence-Alpes-Côte d'Azur",
    },
    academie: {
      code: "23",
      nom: "Nice",
    },
  },
  {
    nom: "Ardèche",
    code: "07",
    region: {
      code: "84",
      nom: "Auvergne-Rhône-Alpes",
    },
    academie: {
      code: "08",
      nom: "Grenoble",
    },
  },
  {
    nom: "Ardennes",
    code: "08",
    region: {
      code: "44",
      nom: "Grand Est",
    },
    academie: {
      code: "19",
      nom: "Reims",
    },
  },
  {
    nom: "Ariège",
    code: "09",
    region: {
      code: "76",
      nom: "Occitanie",
    },
    academie: {
      code: "16",
      nom: "Toulouse",
    },
  },
  {
    nom: "Aube",
    code: "10",
    region: {
      code: "44",
      nom: "Grand Est",
    },
    academie: {
      code: "19",
      nom: "Reims",
    },
  },
  {
    nom: "Aude",
    code: "11",
    region: {
      code: "76",
      nom: "Occitanie",
    },
    academie: {
      code: "11",
      nom: "Montpellier",
    },
  },
  {
    nom: "Aveyron",
    code: "12",
    region: {
      code: "76",
      nom: "Occitanie",
    },
    academie: {
      code: "16",
      nom: "Toulouse",
    },
  },
  {
    nom: "Bouches-du-Rhône",
    code: "13",
    region: {
      code: "93",
      nom: "Provence-Alpes-Côte d'Azur",
    },
    academie: {
      code: "02",
      nom: "Aix-Marseille",
    },
  },
  {
    nom: "Calvados",
    code: "14",
    region: {
      code: "28",
      nom: "Normandie",
    },
    academie: {
      code: "70",
      nom: "Normandie",
    },
  },
  {
    nom: "Cantal",
    code: "15",
    region: {
      code: "84",
      nom: "Auvergne-Rhône-Alpes",
    },
    academie: {
      code: "06",
      nom: "Clermont-Ferrand",
    },
  },
  {
    nom: "Charente",
    code: "16",
    region: {
      code: "75",
      nom: "Nouvelle-Aquitaine",
    },
    academie: {
      code: "13",
      nom: "Poitiers",
    },
  },
  {
    nom: "Charente-Maritime",
    code: "17",
    region: {
      code: "75",
      nom: "Nouvelle-Aquitaine",
    },
    academie: {
      code: "13",
      nom: "Poitiers",
    },
  },
  {
    nom: "Cher",
    code: "18",
    region: {
      code: "24",
      nom: "Centre-Val de Loire",
    },
    academie: {
      code: "18",
      nom: "Orléans-Tours",
    },
  },
  {
    nom: "Corrèze",
    code: "19",
    region: {
      code: "75",
      nom: "Nouvelle-Aquitaine",
    },
    academie: {
      code: "22",
      nom: "Limoges",
    },
  },
  {
    nom: "Côte-d'Or",
    code: "21",
    region: {
      code: "27",
      nom: "Bourgogne-Franche-Comté",
    },
    academie: {
      code: "07",
      nom: "Dijon",
    },
  },
  {
    nom: "Côtes-d'Armor",
    code: "22",
    region: {
      code: "53",
      nom: "Bretagne",
    },
    academie: {
      code: "14",
      nom: "Rennes",
    },
  },
  {
    nom: "Creuse",
    code: "23",
    region: {
      code: "75",
      nom: "Nouvelle-Aquitaine",
    },
    academie: {
      code: "22",
      nom: "Limoges",
    },
  },
  {
    nom: "Dordogne",
    code: "24",
    region: {
      code: "75",
      nom: "Nouvelle-Aquitaine",
    },
    academie: {
      code: "04",
      nom: "Bordeaux",
    },
  },
  {
    nom: "Doubs",
    code: "25",
    region: {
      code: "27",
      nom: "Bourgogne-Franche-Comté",
    },
    academie: {
      code: "03",
      nom: "Besançon",
    },
  },
  {
    nom: "Drôme",
    code: "26",
    region: {
      code: "84",
      nom: "Auvergne-Rhône-Alpes",
    },
    academie: {
      code: "08",
      nom: "Grenoble",
    },
  },
  {
    nom: "Eure",
    code: "27",
    region: {
      code: "28",
      nom: "Normandie",
    },
    academie: {
      code: "70",
      nom: "Normandie",
    },
  },
  {
    nom: "Eure-et-Loir",
    code: "28",
    region: {
      code: "24",
      nom: "Centre-Val de Loire",
    },
    academie: {
      code: "18",
      nom: "Orléans-Tours",
    },
  },
  {
    nom: "Finistère",
    code: "29",
    region: {
      code: "53",
      nom: "Bretagne",
    },
    academie: {
      code: "14",
      nom: "Rennes",
    },
  },
  {
    nom: "Corse-du-Sud",
    code: "2A",
    region: {
      code: "94",
      nom: "Corse",
    },
    academie: {
      code: "27",
      nom: "Corse",
    },
  },
  {
    nom: "Haute-Corse",
    code: "2B",
    region: {
      code: "94",
      nom: "Corse",
    },
    academie: {
      code: "27",
      nom: "Corse",
    },
  },
  {
    nom: "Gard",
    code: "30",
    region: {
      code: "76",
      nom: "Occitanie",
    },
    academie: {
      code: "11",
      nom: "Montpellier",
    },
  },
  {
    nom: "Haute-Garonne",
    code: "31",
    region: {
      code: "76",
      nom: "Occitanie",
    },
    academie: {
      code: "16",
      nom: "Toulouse",
    },
  },
  {
    nom: "Gers",
    code: "32",
    region: {
      code: "76",
      nom: "Occitanie",
    },
    academie: {
      code: "16",
      nom: "Toulouse",
    },
  },
  {
    nom: "Gironde",
    code: "33",
    region: {
      code: "75",
      nom: "Nouvelle-Aquitaine",
    },
    academie: {
      code: "04",
      nom: "Bordeaux",
    },
  },
  {
    nom: "Hérault",
    code: "34",
    region: {
      code: "76",
      nom: "Occitanie",
    },
    academie: {
      code: "11",
      nom: "Montpellier",
    },
  },
  {
    nom: "Ille-et-Vilaine",
    code: "35",
    region: {
      code: "53",
      nom: "Bretagne",
    },
    academie: {
      code: "14",
      nom: "Rennes",
    },
  },
  {
    nom: "Indre",
    code: "36",
    region: {
      code: "24",
      nom: "Centre-Val de Loire",
    },
    academie: {
      code: "18",
      nom: "Orléans-Tours",
    },
  },
  {
    nom: "Indre-et-Loire",
    code: "37",
    region: {
      code: "24",
      nom: "Centre-Val de Loire",
    },
    academie: {
      code: "18",
      nom: "Orléans-Tours",
    },
  },
  {
    nom: "Isère",
    code: "38",
    region: {
      code: "84",
      nom: "Auvergne-Rhône-Alpes",
    },
    academie: {
      code: "08",
      nom: "Grenoble",
    },
  },
  {
    nom: "Jura",
    code: "39",
    region: {
      code: "27",
      nom: "Bourgogne-Franche-Comté",
    },
    academie: {
      code: "03",
      nom: "Besançon",
    },
  },
  {
    nom: "Landes",
    code: "40",
    region: {
      code: "75",
      nom: "Nouvelle-Aquitaine",
    },
    academie: {
      code: "04",
      nom: "Bordeaux",
    },
  },
  {
    nom: "Loir-et-Cher",
    code: "41",
    region: {
      code: "24",
      nom: "Centre-Val de Loire",
    },
    academie: {
      code: "18",
      nom: "Orléans-Tours",
    },
  },
  {
    nom: "Loire",
    code: "42",
    region: {
      code: "84",
      nom: "Auvergne-Rhône-Alpes",
    },
    academie: {
      code: "10",
      nom: "Lyon",
    },
  },
  {
    nom: "Haute-Loire",
    code: "43",
    region: {
      code: "84",
      nom: "Auvergne-Rhône-Alpes",
    },
    academie: {
      code: "06",
      nom: "Clermont-Ferrand",
    },
  },
  {
    nom: "Loire-Atlantique",
    code: "44",
    region: {
      code: "52",
      nom: "Pays de la Loire",
    },
    academie: {
      code: "17",
      nom: "Nantes",
    },
  },
  {
    nom: "Loiret",
    code: "45",
    region: {
      code: "24",
      nom: "Centre-Val de Loire",
    },
    academie: {
      code: "18",
      nom: "Orléans-Tours",
    },
  },
  {
    nom: "Lot",
    code: "46",
    region: {
      code: "76",
      nom: "Occitanie",
    },
    academie: {
      code: "16",
      nom: "Toulouse",
    },
  },
  {
    nom: "Lot-et-Garonne",
    code: "47",
    region: {
      code: "75",
      nom: "Nouvelle-Aquitaine",
    },
    academie: {
      code: "04",
      nom: "Bordeaux",
    },
  },
  {
    nom: "Lozère",
    code: "48",
    region: {
      code: "76",
      nom: "Occitanie",
    },
    academie: {
      code: "11",
      nom: "Montpellier",
    },
  },
  {
    nom: "Maine-et-Loire",
    code: "49",
    region: {
      code: "52",
      nom: "Pays de la Loire",
    },
    academie: {
      code: "17",
      nom: "Nantes",
    },
  },
  {
    nom: "Manche",
    code: "50",
    region: {
      code: "28",
      nom: "Normandie",
    },
    academie: {
      code: "70",
      nom: "Normandie",
    },
  },
  {
    nom: "Marne",
    code: "51",
    region: {
      code: "44",
      nom: "Grand Est",
    },
    academie: {
      code: "19",
      nom: "Reims",
    },
  },
  {
    nom: "Haute-Marne",
    code: "52",
    region: {
      code: "44",
      nom: "Grand Est",
    },
    academie: {
      code: "19",
      nom: "Reims",
    },
  },
  {
    nom: "Mayenne",
    code: "53",
    region: {
      code: "52",
      nom: "Pays de la Loire",
    },
    academie: {
      code: "17",
      nom: "Nantes",
    },
  },
  {
    nom: "Meurthe-et-Moselle",
    code: "54",
    region: {
      code: "44",
      nom: "Grand Est",
    },
    academie: {
      code: "12",
      nom: "Nancy-Metz",
    },
  },
  {
    nom: "Meuse",
    code: "55",
    region: {
      code: "44",
      nom: "Grand Est",
    },
    academie: {
      code: "12",
      nom: "Nancy-Metz",
    },
  },
  {
    nom: "Morbihan",
    code: "56",
    region: {
      code: "53",
      nom: "Bretagne",
    },
    academie: {
      code: "14",
      nom: "Rennes",
    },
  },
  {
    nom: "Moselle",
    code: "57",
    region: {
      code: "44",
      nom: "Grand Est",
    },
    academie: {
      code: "12",
      nom: "Nancy-Metz",
    },
  },
  {
    nom: "Nièvre",
    code: "58",
    region: {
      code: "27",
      nom: "Bourgogne-Franche-Comté",
    },
    academie: {
      code: "07",
      nom: "Dijon",
    },
  },
  {
    nom: "Nord",
    code: "59",
    region: {
      code: "32",
      nom: "Hauts-de-France",
    },
    academie: {
      code: "09",
      nom: "Lille",
    },
  },
  {
    nom: "Oise",
    code: "60",
    region: {
      code: "32",
      nom: "Hauts-de-France",
    },
    academie: {
      code: "20",
      nom: "Amiens",
    },
  },
  {
    nom: "Orne",
    code: "61",
    region: {
      code: "28",
      nom: "Normandie",
    },
    academie: {
      code: "70",
      nom: "Normandie",
    },
  },
  {
    nom: "Pas-de-Calais",
    code: "62",
    region: {
      code: "32",
      nom: "Hauts-de-France",
    },
    academie: {
      code: "09",
      nom: "Lille",
    },
  },
  {
    nom: "Puy-de-Dôme",
    code: "63",
    region: {
      code: "84",
      nom: "Auvergne-Rhône-Alpes",
    },
    academie: {
      code: "06",
      nom: "Clermont-Ferrand",
    },
  },
  {
    nom: "Pyrénées-Atlantiques",
    code: "64",
    region: {
      code: "75",
      nom: "Nouvelle-Aquitaine",
    },
    academie: {
      code: "04",
      nom: "Bordeaux",
    },
  },
  {
    nom: "Hautes-Pyrénées",
    code: "65",
    region: {
      code: "76",
      nom: "Occitanie",
    },
    academie: {
      code: "16",
      nom: "Toulouse",
    },
  },
  {
    nom: "Pyrénées-Orientales",
    code: "66",
    region: {
      code: "76",
      nom: "Occitanie",
    },
    academie: {
      code: "11",
      nom: "Montpellier",
    },
  },
  {
    nom: "Bas-Rhin",
    code: "67",
    region: {
      code: "44",
      nom: "Grand Est",
    },
    academie: {
      code: "15",
      nom: "Strasbourg",
    },
  },
  {
    nom: "Haut-Rhin",
    code: "68",
    region: {
      code: "44",
      nom: "Grand Est",
    },
    academie: {
      code: "15",
      nom: "Strasbourg",
    },
  },
  {
    nom: "Rhône",
    code: "69",
    region: {
      code: "84",
      nom: "Auvergne-Rhône-Alpes",
    },
    academie: {
      code: "10",
      nom: "Lyon",
    },
  },
  {
    nom: "Haute-Saône",
    code: "70",
    region: {
      code: "27",
      nom: "Bourgogne-Franche-Comté",
    },
    academie: {
      code: "03",
      nom: "Besançon",
    },
  },
  {
    nom: "Saône-et-Loire",
    code: "71",
    region: {
      code: "27",
      nom: "Bourgogne-Franche-Comté",
    },
    academie: {
      code: "07",
      nom: "Dijon",
    },
  },
  {
    nom: "Sarthe",
    code: "72",
    region: {
      code: "52",
      nom: "Pays de la Loire",
    },
    academie: {
      code: "17",
      nom: "Nantes",
    },
  },
  {
    nom: "Savoie",
    code: "73",
    region: {
      code: "84",
      nom: "Auvergne-Rhône-Alpes",
    },
    academie: {
      code: "08",
      nom: "Grenoble",
    },
  },
  {
    nom: "Haute-Savoie",
    code: "74",
    region: {
      code: "84",
      nom: "Auvergne-Rhône-Alpes",
    },
    academie: {
      code: "08",
      nom: "Grenoble",
    },
  },
  {
    nom: "Paris",
    code: "75",
    region: {
      code: "11",
      nom: "Île-de-France",
    },
    academie: {
      code: "01",
      nom: "Paris",
    },
  },
  {
    nom: "Seine-Maritime",
    code: "76",
    region: {
      code: "28",
      nom: "Normandie",
    },
    academie: {
      code: "70",
      nom: "Normandie",
    },
  },
  {
    nom: "Seine-et-Marne",
    code: "77",
    region: {
      code: "11",
      nom: "Île-de-France",
    },
    academie: {
      code: "24",
      nom: "Créteil",
    },
  },
  {
    nom: "Yvelines",
    code: "78",
    region: {
      code: "11",
      nom: "Île-de-France",
    },
    academie: {
      code: "25",
      nom: "Versailles",
    },
  },
  {
    nom: "Deux-Sèvres",
    code: "79",
    region: {
      code: "75",
      nom: "Nouvelle-Aquitaine",
    },
    academie: {
      code: "13",
      nom: "Poitiers",
    },
  },
  {
    nom: "Somme",
    code: "80",
    region: {
      code: "32",
      nom: "Hauts-de-France",
    },
    academie: {
      code: "20",
      nom: "Amiens",
    },
  },
  {
    nom: "Tarn",
    code: "81",
    region: {
      code: "76",
      nom: "Occitanie",
    },
    academie: {
      code: "16",
      nom: "Toulouse",
    },
  },
  {
    nom: "Tarn-et-Garonne",
    code: "82",
    region: {
      code: "76",
      nom: "Occitanie",
    },
    academie: {
      code: "16",
      nom: "Toulouse",
    },
  },
  {
    nom: "Var",
    code: "83",
    region: {
      code: "93",
      nom: "Provence-Alpes-Côte d'Azur",
    },
    academie: {
      code: "23",
      nom: "Nice",
    },
  },
  {
    nom: "Vaucluse",
    code: "84",
    region: {
      code: "93",
      nom: "Provence-Alpes-Côte d'Azur",
    },
    academie: {
      code: "02",
      nom: "Aix-Marseille",
    },
  },
  {
    nom: "Vendée",
    code: "85",
    region: {
      code: "52",
      nom: "Pays de la Loire",
    },
    academie: {
      code: "17",
      nom: "Nantes",
    },
  },
  {
    nom: "Vienne",
    code: "86",
    region: {
      code: "75",
      nom: "Nouvelle-Aquitaine",
    },
    academie: {
      code: "13",
      nom: "Poitiers",
    },
  },
  {
    nom: "Haute-Vienne",
    code: "87",
    region: {
      code: "75",
      nom: "Nouvelle-Aquitaine",
    },
    academie: {
      code: "22",
      nom: "Limoges",
    },
  },
  {
    nom: "Vosges",
    code: "88",
    region: {
      code: "44",
      nom: "Grand Est",
    },
    academie: {
      code: "12",
      nom: "Nancy-Metz",
    },
  },
  {
    nom: "Yonne",
    code: "89",
    region: {
      code: "27",
      nom: "Bourgogne-Franche-Comté",
    },
    academie: {
      code: "07",
      nom: "Dijon",
    },
  },
  {
    nom: "Territoire de Belfort",
    code: "90",
    region: {
      code: "27",
      nom: "Bourgogne-Franche-Comté",
    },
    academie: {
      code: "03",
      nom: "Besançon",
    },
  },
  {
    nom: "Essonne",
    code: "91",
    region: {
      code: "11",
      nom: "Île-de-France",
    },
    academie: {
      code: "25",
      nom: "Versailles",
    },
  },
  {
    nom: "Hauts-de-Seine",
    code: "92",
    region: {
      code: "11",
      nom: "Île-de-France",
    },
    academie: {
      code: "25",
      nom: "Versailles",
    },
  },
  {
    nom: "Seine-Saint-Denis",
    code: "93",
    region: {
      code: "11",
      nom: "Île-de-France",
    },
    academie: {
      code: "24",
      nom: "Créteil",
    },
  },
  {
    nom: "Val-de-Marne",
    code: "94",
    region: {
      code: "11",
      nom: "Île-de-France",
    },
    academie: {
      code: "24",
      nom: "Créteil",
    },
  },
  {
    nom: "Val-d'Oise",
    code: "95",
    region: {
      code: "11",
      nom: "Île-de-France",
    },
    academie: {
      code: "25",
      nom: "Versailles",
    },
  },
  {
    nom: "Guadeloupe",
    code: "971",
    region: {
      code: "01",
      nom: "Guadeloupe",
    },
    academie: {
      code: "32",
      nom: "Guadeloupe",
    },
  },
  {
    nom: "Martinique",
    code: "972",
    region: {
      code: "02",
      nom: "Martinique",
    },
    academie: {
      code: "31",
      nom: "Martinique",
    },
  },
  {
    nom: "Guyane",
    code: "973",
    region: {
      code: "03",
      nom: "Guyane",
    },
    academie: {
      code: "33",
      nom: "Guyane",
    },
  },
  {
    nom: "La Réunion",
    code: "974",
    region: {
      code: "04",
      nom: "La Réunion",
    },
    academie: {
      code: "28",
      nom: "La Réunion",
    },
  },
  {
    nom: "Saint-Pierre-et-Miquelon",
    code: "975",
    region: {
      code: "975",
      nom: "Saint-Pierre-et-Miquelon",
    },
    academie: {
      code: "44",
      nom: "Saint-Pierre-et-Miquelon",
    },
  },
  {
    nom: "Mayotte",
    code: "976",
    region: {
      code: "06",
      nom: "Mayotte",
    },
    academie: {
      code: "43",
      nom: "Mayotte",
    },
  },
  {
    code: "977",
    nom: "Saint-Barthélemy",
    region: { code: "977", nom: "Saint-Barthélemy" },
    academie: { code: "32", nom: "Guadeloupe" },
  },
  {
    nom: "Saint-Martin",
    code: "978",
    region: { code: "978", nom: "Saint-Martin" },
    academie: {
      code: "32",
      nom: "Guadeloupe",
    },
  },
  {
    nom: "Terres australes et antarctiques françaises",
    code: "984",
    region: { code: "984", nom: "Terres australes et antarctiques françaises" },
    academie: { code: "00", nom: "Étranger" },
  },
  {
    nom: "Wallis et Futuna",
    code: "986",
    region: { code: "986", nom: "Wallis et Futuna" },
    academie: { code: "42", nom: "Wallis et Futuna" },
  },
  {
    nom: "Polynésie française",
    code: "987",
    region: { code: "987", nom: "Polynésie française" },
    academie: { code: "41", nom: "Polynésie Française" },
  },
  {
    nom: "Nouvelle-Calédonie",
    code: "988",
    region: { code: "988", nom: "Nouvelle-Calédonie" },
    academie: { code: "40", nom: "Nouvelle-Calédonie" },
  },
  {
    nom: "Île de Clipperton",
    code: "989",
    region: { code: "989", nom: "Île de Clipperton" },
    academie: { code: "41", nom: "Polynésie Française" },
  },
] as const satisfies Array<{
  nom: string;
  code: string;
  region: Pick<IRegion, "nom" | "code">;
  academie: Pick<IAcademie, "code" | "nom">;
}>;

const ACADEMIES_PAR_REGION: Record<IRegionCode, { code: string; nom: string }[]> = (() => {
  const academiesParRegion: Record<string, Set<string>> = {};

  const academiesMap: Record<string, string> = {};

  DEPARTEMENTS.forEach((departement) => {
    const regionCode = departement.region.code;
    const academieCode = departement.academie.code;
    const academieName = departement.academie.nom;

    academiesMap[academieCode] = academieName;

    if (!academiesParRegion[regionCode]) {
      academiesParRegion[regionCode] = new Set();
    }

    academiesParRegion[regionCode].add(academieCode);
  });

  const result: Record<string, { code: string; nom: string }[]> = {};

  Object.entries(academiesParRegion).forEach(([regionCode, academieCodesSet]) => {
    result[regionCode] = Array.from(academieCodesSet)
      .map((academieCode) => ({
        code: academieCode,
        nom: academiesMap[academieCode],
      }))
      .sort((a, b) => a.nom.localeCompare(b.nom));
  });

  return result as Record<IRegionCode, { code: string; nom: string }[]>;
})();

type IDepartements = typeof DEPARTEMENTS;
type IDepartement = IDepartements[number];
export type IDepartmentCode = IDepartement["code"];

export const DEPARTEMENTS_BY_CODE: Record<IDepartmentCode, IDepartement> = DEPARTEMENTS.reduce(
  (acc, departement) => {
    acc[departement.code] = departement;
    return acc;
  },
  {} as Record<IDepartmentCode, IDepartement>
);

export function getDepartementCodesFromRegions(regionCodes: string[]): string[] {
  return DEPARTEMENTS.filter((dept) => regionCodes.includes(dept.region.code)).map((dept) => dept.code);
}

const ACADEMIES = [
  { nom: "Étranger", code: "00", id: "ETRANGER" },
  { nom: "Paris", code: "01", id: "PARIS" },
  { nom: "Aix-Marseille", code: "02", id: "AIX-MARSEILLE" },
  { nom: "Besançon", code: "03", id: "BESANCON" },
  { nom: "Bordeaux", code: "04", id: "BORDEAUX" },
  { nom: "Clermont-Ferrand", code: "06", id: "CLERMONT-FERRAND" },
  { nom: "Dijon", code: "07", id: "DIJON" },
  { nom: "Grenoble", code: "08", id: "GRENOBLE" },
  { nom: "Lille", code: "09", id: "LILLE" },
  { nom: "Lyon", code: "10", id: "LYON" },
  { nom: "Montpellier", code: "11", id: "MONTPELLIER" },
  { nom: "Nancy-Metz", code: "12", id: "NANCY-METZ" },
  { nom: "Poitiers", code: "13", id: "POITIERS" },
  { nom: "Rennes", code: "14", id: "RENNES" },
  { nom: "Strasbourg", code: "15", id: "STRASBOURG" },
  { nom: "Toulouse", code: "16", id: "TOULOUSE" },
  { nom: "Nantes", code: "17", id: "NANTES" },
  { nom: "Orléans-Tours", code: "18", id: "ORLEANS-TOURS" },
  { nom: "Reims", code: "19", id: "REIMS" },
  { nom: "Amiens", code: "20", id: "AMIENS" },
  { nom: "Limoges", code: "22", id: "LIMOGES" },
  { nom: "Nice", code: "23", id: "NICE" },
  { nom: "Créteil", code: "24", id: "CRETEIL" },
  { nom: "Versailles", code: "25", id: "VERSAILLES" },
  { nom: "Corse", code: "27", id: "CORSE" },
  { nom: "La Réunion", code: "28", id: "LA REUNION" },
  { nom: "Martinique", code: "31", id: "MARTINIQUE" },
  { nom: "Guadeloupe", code: "32", id: "GUADELOUPE" },
  { nom: "Guyane", code: "33", id: "GUYANE" },
  { nom: "Mayotte", code: "43", id: "MAYOTTE" },
  { nom: "Nouvelle-Calédonie", code: "40", id: "NOUVELLE-CALEDONIE" },
  { nom: "Polynésie Française", code: "41", id: "POLYNESIE-FRANCAISE" },
  { nom: "Wallis et Futuna", code: "42", id: "WALLIS-ET-FUTUNA" },
  { nom: "Saint-Pierre-et-Miquelon", code: "44", id: "SAINT-PIERRE-ET-MIQUELON" },
  { nom: "Normandie", code: "70", id: "NORMANDIE" },
] as const;

export type IAcademieCode = IAcademie["code"];
export type IAcademieId = IAcademie["id"];

export const ACADEMIES_BY_CODE: Record<IAcademieCode, IAcademie> = ACADEMIES.reduce(
  (acc, academie) => {
    acc[academie.code] = academie;
    return acc;
  },
  {} as Record<IAcademieCode, IAcademie>
);

const ACADEMIES_BY_ID: Record<IAcademieId, IAcademie> = ACADEMIES.reduce(
  (acc, academie) => {
    acc[academie.id] = academie;
    return acc;
  },
  {} as Record<IAcademieId, IAcademie>
);

function isAcademieCode(code: string | number): code is IAcademieCode {
  return code in ACADEMIES_BY_CODE;
}

function normalizeAcademieCode(code: string | number): IAcademieCode | null {
  const normalizedCode = code.toString().padStart(2, "0");
  if (isAcademieCode(normalizedCode)) {
    return normalizedCode;
  }

  return null;
}

export function getAcademieByCode(code: string | number): IAcademie | null {
  const normalizedCode = normalizeAcademieCode(code);
  return normalizedCode === null ? null : ACADEMIES_BY_CODE[normalizedCode];
}

export function getAcademieById(id: string): IAcademie | null {
  return ACADEMIES_BY_ID[id as IAcademieId] ?? null;
}

export function getAcademieListByRegion(regionCode: IRegionCode): string[] {
  const academies = ACADEMIES_PAR_REGION[regionCode];
  if (!academies) {
    return [];
  }
  return academies.map(({ code }) => code) as string[];
}

const TERRITOIRE_TYPE = {
  REGION: "region",
  DEPARTEMENT: "departement",
  ACADEMIE: "academie",
};

export const REGIONS_SORTED = sortAlphabeticallyBy("nom", REGIONS).map((region) => {
  return { ...region, type: TERRITOIRE_TYPE.REGION };
});

export const DEPARTEMENTS_SORTED = sortAlphabeticallyBy("code", DEPARTEMENTS).map((departement) => {
  return { ...departement, type: TERRITOIRE_TYPE.DEPARTEMENT };
});

export const ACADEMIES_SORTED = sortAlphabeticallyBy("nom", Object.values(ACADEMIES)).map((academie) => {
  return { ...academie, type: TERRITOIRE_TYPE.ACADEMIE };
});

const REGION_CODES_WITH_SVG = [
  "01",
  "02",
  "03",
  "04",
  "06",
  "11",
  "24",
  "27",
  "28",
  "32",
  "44",
  "52",
  "53",
  "75",
  "76",
  "84",
  "93",
  "94",
] as const;

export const REGIONS_WITH_SVG_SORTED = REGIONS_SORTED.filter((region) =>
  (REGION_CODES_WITH_SVG as readonly string[]).includes(region.code)
);
