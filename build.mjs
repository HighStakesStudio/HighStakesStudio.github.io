#!/usr/bin/env node
/**
 * Construit le site statique High Stakes Studio : une page d'accueil + un dossier par jeu.
 * Chaque jeu = son HTML autonome (tout en un fichier) + manifeste PWA + service worker + icônes,
 * avec des chemins RELATIFS : le site marche sous n'importe quel préfixe (https://<user>.github.io/<repo>/).
 * Usage : node build.mjs   (relit les builds hors ligne des trois dépôts)
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";

const here = new URL(".", import.meta.url).pathname;
const GAMES = [
  {
    dir: "conglomerat", name: "Conglomérat", short: "Conglomérat", version: "1.4",
    html: "/workspace/conglomerat/dist-offline/conglomerat-offline.html", icons: "/workspace/conglomerat/public",
    theme: "#0f2340", desc: "Bâtissez un conglomérat québécois : commerce, restauration, hôtellerie, industrie, médias et finance.",
  },
  {
    dir: "tarifs", name: "Tarifs!", short: "Tarifs!", version: "3.6.0",
    html: "/workspace/tarifs-v3.6.0-6ea7608.html", icons: "/workspace/tarifs/public",
    theme: "#0e1317", desc: "Premier ministre du Canada face aux tarifs du président Grant.",
  },
  {
    dir: "canada-destiny", name: "Canada Destiny", short: "Canada Destiny", version: "1.3.1",
    html: "/workspace/canada-destiny/dist-offline/canada-destiny-offline.html", icons: "/workspace/canada-destiny/public",
    theme: "#0e1317", desc: "Premier ministre du Canada dans un monde vivant de 80 pays : géopolitique, défense, commerce, Parlement.",
  },
  {
    dir: "yukon", name: "Ruisseau d'Or", short: "Ruisseau d'Or", version: "1.0.0",
    html: "/workspace/yukon/dist-offline/yukon-offline.html", icons: "/workspace/yukon/public",
    theme: "#0a111c", desc: "Survie au Yukon : tente de prospecteur, poêle à bois, chien, or du ruisseau, trois hivers.",
  },
  {
    dir: "hockey", name: "Mise au jeu", short: "Mise au jeu", version: "1.2.1",
    html: "/workspace/hockey/dist-offline/hockey-offline.html", icons: "/workspace/hockey/public",
    theme: "#07101d", desc: "Directeur général du Mont-Royal : plafond salarial, échanges, repêchage, club-école, aréna et Coupe Stanislas.",
  },
  {
    dir: "manufacture", name: "Manufacture", short: "Manufacture", version: "1.0",
    html: "/workspace/manufacture/dist-offline/manufacture-offline.html", icons: "/workspace/manufacture/public",
    theme: "#121315", desc: "De la petite usine de Drummondville à la multinationale : lignes, marques maison, logistique, rachats de rivaux.",
  },
  {
    dir: "nordic", name: "Nordic Resources", short: "Nordic", version: "17.1",
    html: "/workspace/nordic-resources-v17.1-550fc8f.html", icons: "/workspace/nordic/public",
    theme: "#14140f", desc: "Société minière et pétrolière : du capital de départ au premier cash-flow libre.",
  },
  {
    dir: "fix", name: "FIX", short: "FIX", version: "1.5.0",
    html: "/workspace/fix/dist-offline/fix-offline.html", icons: "/workspace/fix/public",
    theme: "#0d0718", desc: "Du club vidéo de 1985 au géant du streaming de 2025 : cassettes, DVD, service en ligne, studio et direct.",
  },
  {
    dir: "ferme", name: "Ferme", short: "Ferme", version: "0.3",
    html: "/workspace/ferme/dist-offline/ferme-offline.html", icons: "/workspace/ferme/public",
    theme: "#1f3a1a", desc: "De la fermette à l'empire agricole : cultures, élevage, transformation, marques et fermes partout dans le monde.",
  },
  {
    dir: "empire-ombre", name: "Empire de l'Ombre", short: "Empire", version: "1.0",
    html: "/workspace/empire-ombre/dist-offline/empire-ombre-offline.html", icons: "/workspace/empire-ombre-icons",
    theme: "#0f1115", desc: "Tycoon criminel réaliste : du petit gang au cartel international, de Montréal à Medellín.",
  },
  {
    dir: "vie", name: "Une vie à bâtir", short: "Une vie", version: "0.2.1",
    html: "/workspace/une-vie-a-batir-v0.2.1-5f2a6da.html", icons: "/workspace/vie/public",
    theme: "#F6F1E8", desc: "De 17 à 30 ans : trouve un emploi, étudie, fonde ton entreprise et bâtis ta vie dans l’une des trois villes de Norvalie.",
  },
  {
    dir: "slots", name: "Jackpot Palace", short: "Jackpot", version: "0.2",
    html: "/workspace/jackpot-palace-v0.2-321698e.html", icons: "/workspace/slots-icons",
    theme: "#160B2E", desc: "Casino de machines à sous en jetons fictifs : six machines, cascades, tours gratuits, bonus et jackpot. Aucun argent réel.",
  },
];
const ICONS = ["icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "favicon.svg"];

const head = (g) => `
<link rel="manifest" href="./manifest.webmanifest" />
<link rel="apple-touch-icon" href="./apple-touch-icon.png" />
<link rel="icon" href="./favicon.svg" type="image/svg+xml" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-title" content="${g.short}" />
<script>
  // PWA : service worker du dossier du jeu (portée distincte = application distincte).
  if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
    addEventListener("load", function () {
      navigator.serviceWorker.register("./sw.js", { scope: "./", updateViaCache: "none" }).then(function (r) { r.update().catch(function () {}); }).catch(function () {});
    });
    // Nouvelle version active : recharger une seule fois (la partie est déjà enregistrée), jamais en boucle.
    var hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (!hadController) return;
      try { if (sessionStorage.getItem("hss-sw-reload")) return; sessionStorage.setItem("hss-sw-reload", "1"); } catch (e) { return; }
      location.reload();
    });
  }
  // Sauvegardes protégées contre le ménage automatique du navigateur.
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
</script>`;

const sw = (g, hash) => `/* Service worker ${g.name} v${g.version} — jeu hors ligne. */
const CACHE = "hss-${g.dir}-${hash}";
const FILES = ["./", "./index.html", "./manifest.webmanifest", ${ICONS.map((i) => `"./${i}"`).join(", ")}];
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("hss-${g.dir}-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
// Réseau d'abord pour la page (mises à jour), cache sinon ; cache d'abord pour le reste.
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put("./index.html", copy)); return r; })
        .catch(() => caches.match("./index.html")),
    );
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});
`;

for (const g of GAMES) {
  const out = join(here, g.dir);
  mkdirSync(out, { recursive: true });
  let html = readFileSync(g.html, "utf8");
  html = html.replace(/<link rel="(manifest|apple-touch-icon)"[^>]*>/g, "");
  html = html.replace("</head>", `${head(g)}\n</head>`);
  writeFileSync(join(out, "index.html"), html);
  for (const i of ICONS) if (existsSync(join(g.icons, i))) copyFileSync(join(g.icons, i), join(out, i));
  const manifest = {
    name: g.name, short_name: g.short, description: g.desc, lang: "fr-CA",
    id: "./", start_url: "./", scope: "./", display: "standalone", orientation: "any",
    background_color: g.theme, theme_color: g.theme, categories: ["games", "simulation"],
    icons: [
      { src: "./icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "./icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "./icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  const hash = createHash("sha1").update(html).digest("hex").slice(0, 10);
  // Un jeu peut versionner son propre sw.js / manifest.webmanifest (dossier public) : ils priment sur les gabarits.
  const ownSw = join(g.icons, "sw.js"), ownManifest = join(g.icons, "manifest.webmanifest");
  if (existsSync(ownManifest)) copyFileSync(ownManifest, join(out, "manifest.webmanifest"));
  else writeFileSync(join(out, "manifest.webmanifest"), JSON.stringify(manifest, null, 2));
  if (existsSync(ownSw)) writeFileSync(join(out, "sw.js"), readFileSync(ownSw, "utf8").replace('const CACHE = "__CACHE__"', `const CACHE = "hss-${g.dir}-v${g.version}-${hash}"`));
  else writeFileSync(join(out, "sw.js"), sw(g, hash));
  console.log(`[site] ${g.dir}/ v${g.version} (${Math.round(html.length / 1024)} Ko)`);
}
mkdirSync(join(here, "assets"), { recursive: true });
copyFileSync("/workspace/hss-logo/high-stakes-studio-carre.png", join(here, "assets/studio.png"));
copyFileSync("/workspace/hss-logo/high-stakes-studio-icone.png", join(here, "assets/studio-icone.png"));
copyFileSync("/workspace/tarifs-logo/tarifs-logo-carre.png", join(here, "assets/tarifs.png"));
copyFileSync("/workspace/conglomerat/public/icon-512.png", join(here, "assets/conglomerat.png"));
copyFileSync("/workspace/nordic/public/icon-512.png", join(here, "assets/nordic.png"));
copyFileSync("/workspace/yukon/public/icon-512.png", join(here, "assets/yukon.png"));
copyFileSync("/workspace/hockey/public/icon-512.png", join(here, "assets/hockey.png"));
copyFileSync("/workspace/manufacture/public/icon-512.png", join(here, "assets/manufacture.png"));
copyFileSync("/workspace/canada-destiny/public/icon-512.png", join(here, "assets/canada-destiny.png"));
copyFileSync("/workspace/fix/public/icon-512.png", join(here, "assets/fix.png"));
copyFileSync("/workspace/vie/public/icon-512.png", join(here, "assets/vie.png"));
copyFileSync("/workspace/slots-icons/icon-512.png", join(here, "assets/slots.png"));
writeFileSync(join(here, ".nojekyll"), "");
