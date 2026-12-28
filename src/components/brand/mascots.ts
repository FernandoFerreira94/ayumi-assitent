/**
 * Mascotes do Bubbly (a Bolha é o padrão de todo mundo; login e ícone da tela de início são sempre dela):
 * cada um troca as cores do app (mascot-themes.css), o corpo da Bolha (MascotBodies.tsx) e a abertura.
 * Cada um tem o próprio rosto (Rostos.tsx para os 6 primeiros, Receitas.tsx para os demais); humores, reações e
 * acessórios de data valem para todos.
 * Pranchas: "Temas do Mimo" (bichos de 10/11) e "Mascotes masculinos" (pessoas e bichos de 02/12).
 * Cada pessoa escolhe o seu em Meu perfil (memberships.mascot), separado por categoria (group).
 */
export const MASCOTS = [
  { id: "bolha", name: "Bolha", tag: "Lavanda, o padrão do Bubbly", primary: "#6D4AFF", group: "padrao" },
  { id: "topete", name: "Topete", tag: "Topete e costeleta, azul-marinho", primary: "#1E40AF", group: "masculino" },
  { id: "barba", name: "Barba", tag: "Barba cheia, verde-musgo", primary: "#4D6B1F", group: "masculino" },
  { id: "bone", name: "Boné", tag: "Boné de aba reta, vermelho", primary: "#B42318", group: "masculino" },
  { id: "coque", name: "Coque", tag: "Coque no alto, terracota", primary: "#A3441F", group: "masculino" },
  { id: "fone", name: "Fone", tag: "Fone de ouvido, azul-petróleo", primary: "#0E7490", group: "masculino" },
  { id: "oculos", name: "Óculos", tag: "Óculos mostarda, grafite", primary: "#374151", group: "masculino" },
  { id: "careca", name: "Careca", tag: "Careca com cavanhaque, esmeralda", primary: "#047857", group: "masculino" },
  { id: "bigode", name: "Bigode", tag: "Grisalho de bigode, vinho", primary: "#8A2340", group: "masculino" },
  { id: "dreads", name: "Dreads", tag: "Dreads presos, verde-petróleo", primary: "#115E59", group: "masculino" },
  { id: "black", name: "Black", tag: "Black power com pente, índigo", primary: "#4338CA", group: "masculino" },
  { id: "cachos", name: "Cachos", tag: "Cabelo cacheado, coral", primary: "#B83A36", group: "feminino" },
  { id: "franja", name: "Franja", tag: "Chanel com franja, ameixa", primary: "#7E3A8C", group: "feminino" },
  { id: "rabo", name: "Rabo", tag: "Rabo de cavalo, turquesa", primary: "#0B7F72", group: "feminino" },
  { id: "trancas", name: "Tranças", tag: "Tranças com miçanga, cobre", primary: "#9A4E1F", group: "feminino" },
  { id: "gatinho", name: "Gatinho", tag: "Coque e óculos gatinho, azul-royal", primary: "#3554D1", group: "feminino" },
  { id: "lenco", name: "Lenço", tag: "Lenço com laço, mostarda", primary: "#8C6A0C", group: "feminino" },
  { id: "ondas", name: "Ondas", tag: "Cabelo longo ondulado, telha", primary: "#C2410C", group: "feminino" },
  { id: "flor", name: "Flor", tag: "Black power com flor, fúcsia", primary: "#A21CAF", group: "feminino" },
  { id: "perola", name: "Pérola", tag: "Grisalha de brinco de pérola, azul-lagoa", primary: "#1F6F8B", group: "feminino" },
  { id: "pompom", name: "Pompom", tag: "Dois coquinhos, rosa-choque", primary: "#C81E6B", group: "feminino" },
  { id: "mia", name: "Mia", tag: "Gatinha em menta", primary: "#0A7A67", group: "animais" },
  { id: "caramelo", name: "Caramelo", tag: "Vira-lata caramelo", primary: "#9C5714", group: "animais" },
  { id: "lulu", name: "Lulu", tag: "Coelhinha rosa", primary: "#C2346B", group: "animais" },
  { id: "pingo", name: "Pingo", tag: "Pinguim azul", primary: "#2563C9", group: "animais" },
  { id: "mel", name: "Mel", tag: "Ursinha cor de mel", primary: "#E3A51A", group: "animais" },
  { id: "bambu", name: "Bambu", tag: "Panda grafite", primary: "#2B2A33", group: "animais" },
  { id: "dino", name: "Dino", tag: "Dinossauro de crista, verde", primary: "#15803D", group: "animais" },
  { id: "tubarao", name: "Tubarão", tag: "Tubarão sorridente, azul-oceano", primary: "#0369A1", group: "animais" },
  { id: "polvo", name: "Polvo", tag: "Polvo multitarefa, bordô", primary: "#9F1239", group: "animais" },
  { id: "gorila", name: "Gorila", tag: "Gorila gente boa, grafite", primary: "#3F3F46", group: "animais" },
  { id: "capivara", name: "Capivara", tag: "Capivara com laranja na cabeça, cacau", primary: "#6F4E37", group: "animais" },
  { id: "papagaio", name: "Papagaio", tag: "Papagaio tagarela, verde-limão", primary: "#3F7D0A", group: "animais" },
  { id: "abobora", name: "Abóbora", tag: "Laranja e preto", primary: "#F26B1D", group: "animais" },
] as const;

/** Categorias do seletor de Meu perfil, na ordem em que aparecem (a Bolha fica em destaque acima delas). */
export const MASCOT_GROUPS = [
  { id: "masculino", name: "Masculino" },
  { id: "feminino", name: "Feminino" },
  { id: "animais", name: "Animais" },
] as const;

export type MascotGroup = (typeof MASCOTS)[number]["group"];

export type MascotKind = (typeof MASCOTS)[number]["id"];

/** Emoji de cada mascote, usado no título dos avisos no celular (o iOS não deixa trocar a imagem do aviso). */
export const MASCOT_EMOJI: Record<MascotKind, string> = {
  bolha: "🫧",
  abobora: "🎃",
  mia: "🐱",
  caramelo: "🐶",
  lulu: "🐰",
  pingo: "🐧",
  mel: "🐻",
  bambu: "🐼",
  topete: "💈",
  barba: "🧔",
  bone: "🧢",
  coque: "💇‍♂️",
  fone: "🎧",
  oculos: "🤓",
  cachos: "👩‍🦱",
  franja: "💇‍♀️",
  rabo: "🎀",
  trancas: "🪢",
  gatinho: "👓",
  lenco: "🧣",
  dino: "🦖",
  tubarao: "🦈",
  polvo: "🐙",
  gorila: "🦍",
  capivara: "🦫",
  papagaio: "🦜",
  careca: "✨",
  bigode: "🥸",
  dreads: "🌿",
  black: "✊",
  ondas: "🌊",
  flor: "🌺",
  perola: "🦪",
  pompom: "🎀",
};

/**
 * Título do aviso no celular com o emoji do mascote da pessoa (o iOS não deixa trocar a imagem do aviso).
 * Não repete o emoji se ele já estiver lá.
 */
export const mascotTitle = (title: string, mascot?: string | null) => {
  if (!mascot || !isMascotKind(mascot)) return title;
  const emoji = MASCOT_EMOJI[mascot];
  return title.endsWith(emoji) ? title : `${title} ${emoji}`;
};

export const DEFAULT_MASCOT: MascotKind = "bolha";

export const isMascotKind = (v: unknown): v is MascotKind => MASCOTS.some((m) => m.id === v);

/** Guardado no aparelho para o tema aparecer já na primeira pintura (antes de o servidor responder). */
export const MASCOT_STORAGE = "mimo-mascot";

/** Script do <head>: aplica o tema salvo no aparelho antes da primeira pintura. O login é sempre da Bolha. */
export const mascotGate = `try{var m=localStorage.getItem("${MASCOT_STORAGE}");if(location.pathname.indexOf("/login")!==0&&m&&/^[a-z]+$/.test(m)&&m!=="${DEFAULT_MASCOT}")document.documentElement.dataset.mascot=m}catch(e){}`;

/** Prancha de 28/12: entram no seletor só na conta da prévia; quem já tiver um deles salvo é desenhado igual. */
export const NOVOS: readonly MascotKind[] = ["careca", "bigode", "dreads", "black", "ondas", "flor", "perola", "pompom"];
