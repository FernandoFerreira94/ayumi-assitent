import { APP_STORE_LIVE } from "@/features/install/store";
import type { Ficha } from "./tipos";

/** Antes de usar o app: criar a conta, entrar e instalar. Conferido em app/login, app/redefinir-senha e features/install. */
export const comecar: readonly Ficha[] = [
  {
    id: "criar-conta",
    titulo: "Criar a conta",
    resumo: "Cadastro com Google ou com e-mail e senha, e o primeiro acesso.",
    quem: "todos",
    plano: "todos",
    link: "/login",
    telas: ["/login", "/primeiro-acesso"],
    busca: [],
    passos: [
      "Abra o link no celular.",
      "Para usar o Google, toque em Entrar com Google e escolha a conta.",
      "Para usar e-mail, toque em Criar conta, preencha Seu nome, E-mail e Crie uma senha, e toque em Criar conta.",
      "Abra o e-mail que chegou e toque no link para confirmar. O link vale por 24 horas.",
      "No primeiro acesso, o app pede seus dados, os do estabelecimento e os horários de trabalho. Toque em Continuar em cada tela.",
      "Depois, cadastre os serviços e conecte o WhatsApp em Ajustes.",
    ],
    duvidas: [
      { p: "O e-mail não chegou.", r: "Olhe o spam ou Promoções. Na tela de confirmação, toque em Reenviar e-mail (libera depois de 60 segundos)." },
      { p: "A senha precisa de quê?", r: "Pelo menos 8 caracteres, com letra maiúscula, minúscula, número e símbolo. O app mostra a lista enquanto você digita." },
      { p: "Preciso de cartão?", r: "Para criar a conta, não." },
    ],
    fonte: "plataforma.md",
  },
  {
    id: "login-senha",
    titulo: "Entrar no app e recuperar a senha",
    resumo: "Entrar com Google ou e-mail; esqueci minha senha.",
    quem: "todos",
    plano: "todos",
    link: "/login",
    telas: ["/redefinir-senha"],
    busca: [],
    passos: [
      "Abra o link.",
      "Toque em Entrar com Google, ou em Continuar com e-mail.",
      "Com e-mail, digite o e-mail e a senha e toque em Entrar.",
      "Se esqueceu a senha, toque em Esqueci minha senha, digite o e-mail da conta e toque em Enviar link.",
      "Abra o e-mail e toque no link. Ele vale por 30 minutos e só funciona uma vez.",
      "Digite a senha nova duas vezes e toque em Salvar e entrar.",
    ],
    duvidas: [
      { p: "O e-mail do link não chegou.", r: "Olhe o spam ou Promoções." },
      { p: "Entro pelo Google, preciso de senha?", r: "Não. É só tocar em Entrar com Google." },
      {
        p: "Como troco a senha sem sair do app?",
        r: "Em Meu perfil, no cartão Você, toque em Trocar na linha Senha. Os outros aparelhos saem da conta. Se entra só pelo Google ou pela Apple, o botão é Criar.",
      },
      { p: "Disse que confirme o e-mail.", r: "A conta nova só abre depois de tocar no link de confirmação que chega por e-mail. Entrar de novo manda outro link." },
    ],
    fonte: "plataforma.md",
  },
  {
    id: "o-que-faz-o-botao",
    titulo: "Saber o que um botão faz",
    resumo: "Segurar um botão de ação mostra a explicação dele.",
    quem: "todos",
    plano: "todos",
    link: "/agenda",
    telas: [],
    busca: [],
    passos: [
      "Aperte o botão e segure por meio segundo, sem mexer o dedo.",
      "Leia a explicação e toque em Entendi. A ação não é feita.",
      "Para fazer a ação, toque no botão normalmente.",
    ],
    duvidas: [{ p: "Segurei e o botão executou.", r: "Os botões que dizem Segure para excluir ou cancelar executam ao segurar, de propósito." }],
    fonte: "marca-ui.md",
  },
  {
    id: "instalar-app",
    titulo: "Instalar o app no celular",
    resumo: APP_STORE_LIVE
      ? "iPhone pela App Store; Android pelo Google Play."
      : "iPhone pela tela de início do Safari; Android pelo Google Play.",
    quem: "todos",
    plano: "todos",
    link: "/login",
    telas: [],
    busca: [],
    passos: [
      ...(APP_STORE_LIVE
        ? ["No iPhone, baixe o Bubbly na App Store, pelo botão Baixar na App Store que aparece na tela de entrada."]
        : [
            "No iPhone, abra o link no Safari (se abriu pelo Instagram ou WhatsApp, toque em ••• e escolha abrir no Safari).",
            "Toque em Compartilhar, na barra do Safari. Se não aparecer, toque antes em •••.",
            "Role a lista e toque em Adicionar à Tela de Início, depois em Adicionar.",
          ]),
      "No Android, baixe o Bubbly no Google Play, pelo botão Disponível no Google Play que aparece na tela de entrada.",
    ],
    duvidas: [
      { p: "Dá para usar no computador?", r: "Dá. Abra o link no navegador e entre com a sua conta." },
      { p: "As clientes precisam instalar?", r: "Não. Elas só respondem as mensagens no WhatsApp e, se você usa o link de agendamento, marcam pelo navegador." },
    ],
    fonte: "perfil-ajustes.md",
  },
];
