import { seo } from "../../../lib/seo";
import { getFlags, getParams, on } from "../../../lib/flags";

export async function generateMetadata({ params }) {
  const { locale } = await params;
  const T = { pt: "Sobre o Seismo", en: "About Seismo" };
  const D = { pt: "O que é o Seismo, de onde vêm os dados e como cuidamos da privacidade.", en: "What Seismo is, where the data comes from and how we handle privacy." };
  const k = locale === "en" ? "en" : "pt";
  return seo(locale, "/about", { title: T[k], description: D[k] });
}

const CONTENT = {
  pt: {
    title: "Sobre o Seismo",
    paras: [
      "O Seismo é um fansite de Tibia que sente o tremor de cada mundo. A cada 5 minutos ele tira uma foto de quem está online em todos os mundos e, uma vez por dia, lê as estatísticas de criaturas, as guilds e as casas. Com isso mostra quando cada mundo joga, como os mundos estão de saúde, o que acontece nas guilds e no mercado de casas, onde mais se caça e quando as raids aparecem.",
      "Tudo se atualiza sozinho, sem ninguém digitando nada. Os dados vêm da API comunitária TibiaData, que lê o tibia.com.",
      "Privacidade vem primeiro: não guardamos horários de login de ninguém, os mapas de calor são só agregados e qualquer dono de personagem pode sair do site pelo opt-out.",
      "O Seismo é um projeto de fã, sem fins lucrativos e sem anúncios, e não tem ligação com a CipSoft GmbH. Tibia é um jogo da CipSoft GmbH, e todo o conteúdo do site oficial do Tibia e tudo o que a CipSoft fornece, como as imagens do jogo, tem copyright da CipSoft GmbH.",
    ],
    sources: "Fontes e créditos",
    source_list: [
      ["TibiaData", "https://tibiadata.com", "personagens, mundos, guilds, casas, criaturas e kill statistics (lidos do tibia.com)."],
      ["TibiaWiki", "https://tibia.fandom.com", "monstros, fraquezas, áreas de caça, raids, itens e imagens, sob licença CC BY-SA."],
      ["TibiaPal", "https://tibiapal.com/hunting", "hunts testadas, levels, exp, loot e vídeos, por Kusnier, usados com permissão."],
      ["TibiaMaps", "https://tibiamaps.io", "mapa do jogo; o mapa em si tem copyright da CipSoft GmbH."],
    ],
    links: [["privacy", "Política de privacidade"], ["opt-out", "Tirar meu personagem do Seismo"]],
    code: "Código aberto:",
    contact: "Contato",
    who: "Responsável",
    character: "Personagem",
    email: "E-mail",
    contact_form: "Para apontar um erro nos dados, use o formulário",
    form_link: "Encontrou um erro?",
  },
  en: {
    title: "About Seismo",
    paras: [
      "Seismo is a Tibia fansite that feels every world shake. Every 5 minutes it takes a snapshot of who is online in every world and, once a day, reads creature statistics, guilds and houses. From that it shows when each world plays, how healthy each world is, what happens in guilds and the house market, where people hunt the most and when raids show up.",
      "Everything updates by itself, with nobody typing anything in. Data comes from the community API TibiaData, which reads tibia.com.",
      "Privacy comes first: we store nobody's login times, heatmaps are aggregates only, and any character owner can leave the site through the opt-out.",
      "Seismo is a non-profit fan project with no ads and is not affiliated with CipSoft GmbH. Tibia is made by CipSoft GmbH, and all content from the official Tibia website and everything provided by CipSoft, such as the game graphics, is copyrighted by CipSoft GmbH.",
    ],
    sources: "Sources and credits",
    source_list: [
      ["TibiaData", "https://tibiadata.com", "characters, worlds, guilds, houses, creatures and kill statistics (read from tibia.com)."],
      ["TibiaWiki", "https://tibia.fandom.com", "monsters, weaknesses, hunting areas, raids, items and images, under the CC BY-SA license."],
      ["TibiaPal", "https://tibiapal.com/hunting", "tested hunts, levels, exp, loot and videos, by Kusnier, used with permission."],
      ["TibiaMaps", "https://tibiamaps.io", "game map; the map itself is copyrighted by CipSoft GmbH."],
    ],
    links: [["privacy", "Privacy policy"], ["opt-out", "Remove my character from Seismo"]],
    code: "Open source:",
    contact: "Contact",
    who: "Run by",
    character: "Character",
    email: "E-mail",
    contact_form: "To point out a mistake in the data, use the form",
    form_link: "Found a mistake?",
  },
};

export default async function About({ params }) {
  const { locale } = await params;
  const c = CONTENT[locale] || CONTENT.pt;
  const [p, f] = await Promise.all([getParams(), getFlags()]);
  const char = p.public_character;
  const rows = [
    p.public_name && [c.who, p.public_name],
    char && [c.character, <a key="c" href={`https://www.tibia.com/community/?subtopic=characters&name=${encodeURIComponent(char)}`}>{char}</a>],
    p.public_contact && [c.email, <code key="e" style={{ userSelect: "all" }}>{p.public_contact}</code>],
  ].filter(Boolean);
  return (
    <section className="card" style={{ maxWidth: 820 }}>
      <h1>{c.title}</h1>
      {c.paras.map((p) => <p key={p.slice(0, 32)}>{p}</p>)}
      <h2 style={{ marginTop: 22 }}>{c.sources}</h2>
      <ul>
        {c.source_list.map(([name, url, what]) => (
          <li key={name}><a href={url} target="_blank" rel="noopener">{name}</a>: {what}</li>
        ))}
      </ul>
      <ul>
        {c.links.map(([href, label]) => <li key={href}><a href={`/${locale}/${href}`}>{label}</a></li>)}
      </ul>
      {rows.length > 0 && (
        <>
          <h2 style={{ marginTop: 22 }}>{c.contact}</h2>
          <ul>{rows.map(([k, v]) => <li key={k}>{k}: {v}</li>)}</ul>
          {on(f, "feedback_form") && <p className="muted">{c.contact_form} <a href={`/${locale}/feedback`}>{c.form_link}</a></p>}
        </>
      )}
      <p className="muted">{c.code} <a href="https://github.com/bbicudo/seismo">github.com/bbicudo/seismo</a></p>
    </section>
  );
}
