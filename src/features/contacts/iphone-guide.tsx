import type { GuideStep } from "@/components/ui/StepGuide";
import { Arrow, Art, Badge, Bar, Callout, Phone, Ring, T } from "@/components/ui/GuideArt";

const BLUE = "#007aff"; // azul de sistema do iOS, o mesmo de calendar-feed/icloud-guide.tsx

/** Passo 1: Contatos, aba "Contatos" na barra flutuante de baixo (Chamadas · Contatos · Teclado + lupa). */
function OpenContacts() {
  return (
    <Art>
      <Phone x={24} y={-100}>
        {[118, 146, 174, 202].map((y) => (
          <g key={y}>
            <Bar x={12} y={y} w={90} />
            <rect x={12} y={y + 16} width={136} height={1} fill="#ecebf2" />
          </g>
        ))}
        {[110, 130, 150, 170, 190, 210].map((y) => (
          <circle key={y} cx={154} cy={y} r={1.6} fill={BLUE} />
        ))}
        <rect x={6} y={240} width={118} height={34} rx={17} fill="#ffffff" stroke="#ecebf2" />
        <circle cx={26} cy={254} r={5} fill="#c9c6d6" />
        <rect x={42} y={243} width={44} height={28} rx={14} fill="#eef3ff" />
        <circle cx={64} cy={252} r={5} fill={BLUE} />
        <T x={64} y={266} size={6.5} anchor="middle" fill={BLUE}>
          Contatos
        </T>
        <circle cx={104} cy={254} r={5} fill="#c9c6d6" />
        <circle cx={142} cy={257} r={15} fill="#ffffff" stroke="#ecebf2" />
        <circle cx={141} cy={256} r={4.5} stroke="#8e8a9e" strokeWidth={1.6} />
      </Phone>
      <Ring x={69} y={150} w={46} h={30} r={15} />
      <Callout x={206} y={40} w={104} lines={["Contatos"]} />
      <Arrow x1={236} y1={70} x2={120} y2={154} bend={-20} />
    </Art>
  );
}

/** Passo 2: em Contatos, o "‹" no alto à esquerda leva a Listas. */
function BackToLists() {
  return (
    <Art>
      <Phone x={24} y={12}>
        <circle cx={18} cy={40} r={11} fill="#f1eff8" />
        <path d="M20 35 l-5 5 l5 5" stroke="#17142b" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={142} cy={40} r={11} fill="#f1eff8" />
        <path d="M142 35 v10 M137 40 h10" stroke="#17142b" strokeWidth={2} strokeLinecap="round" />
        <T x={10} y={74} size={16}>
          Contatos
        </T>
        {[90, 118, 146, 174].map((y) => (
          <g key={y}>
            <Bar x={10} y={y} w={84} />
            <rect x={10} y={y + 16} width={138} height={1} fill="#ecebf2" />
          </g>
        ))}
      </Phone>
      <Ring x={34} y={44} w={26} h={26} r={13} />
      <Callout x={206} y={30} w={104} lines={["Listas"]} />
      <Arrow x1={226} y1={60} x2={66} y2={58} bend={-26} />
    </Art>
  );
}

/** Passo 3: Listas › tocar e segurar o cartão "Todos os Contatos". */
function HoldAll() {
  return (
    <Art>
      <Phone x={24} y={12} screen="#f6f5fa">
        <T x={10} y={42} size={8} fill={BLUE}>
          Editar
        </T>
        <T x={150} y={42} size={8} fill={BLUE} anchor="end">
          Adicionar Lista
        </T>
        <T x={10} y={70} size={16}>
          Listas
        </T>
        <rect x={8} y={80} width={144} height={28} rx={10} fill="#ffffff" />
        <circle cx={22} cy={94} r={7} fill={BLUE} />
        <T x={34} y={97} size={9}>
          Todos os Contatos
        </T>
        <Bar x={128} y={91} w={16} h={6} fill="#dcd9e8" />
        <T x={12} y={124} size={7} fill="#8e8a9e">
          ICLOUD
        </T>
        <rect x={8} y={130} width={144} height={26} rx={10} fill="#ffffff" />
        <T x={20} y={147} size={8.5}>
          Todos do iCloud
        </T>
        <T x={12} y={172} size={7} fill="#8e8a9e">
          GMAIL
        </T>
        <rect x={8} y={178} width={144} height={26} rx={10} fill="#ffffff" />
      </Phone>
      <Ring x={37} y={97} w={144} h={28} r={10} />
      <Callout x={206} y={30} w={104} lines={["Toque e", "segure"]} />
      <Arrow x1={232} y1={76} x2={186} y2={108} bend={-14} />
    </Art>
  );
}

/** Passo 4: o cartão sobe, o fundo escurece e aparece o menu com "Exportar". */
function ExportMenu() {
  return (
    <Art>
      <Phone x={24} y={12} screen="#8e8a9e">
        <rect x={8} y={70} width={144} height={28} rx={10} fill="#ffffff" />
        <circle cx={22} cy={84} r={7} fill={BLUE} />
        <T x={34} y={87} size={9}>
          Todos os Contatos
        </T>
        <rect x={8} y={106} width={116} height={30} rx={10} fill="#ffffff" />
        <T x={18} y={125} size={9}>
          Exportar
        </T>
        <path
          d="M106 114 v9 M102 117.5 l4 -4 l4 4 M100 121 v6 h12 v-6"
          stroke="#17142b"
          strokeWidth={1.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Phone>
      <Ring x={37} y={123} w={116} h={30} r={10} />
      <Callout x={206} y={30} w={104} lines={["Exportar"]} />
      <Arrow x1={236} y1={60} x2={158} y2={134} bend={-16} />
    </Art>
  );
}

/** Passo 5: na folha de compartilhar, "Salvar em Arquivos". */
function SaveToFiles() {
  return (
    <Art>
      <Phone x={24} y={-100}>
        <rect x={0} y={0} width={160} height={290} fill="#c9c6d6" />
        <rect x={0} y={120} width={160} height={170} rx={16} fill="#f8f7fc" />
        <Bar x={10} y={134} w={70} h={7} />
        {[18, 52, 86, 120].map((x) => (
          <circle key={x} cx={x + 4} cy={166} r={12} fill="#e9e6f4" />
        ))}
        <rect x={8} y={190} width={144} height={30} rx={8} fill="#ffffff" />
        <T x={16} y={209} size={9}>
          Salvar em Arquivos
        </T>
        <rect x={8} y={226} width={144} height={30} rx={8} fill="#ffffff" />
        <Bar x={16} y={238} w={60} h={6} />
      </Phone>
      <Ring x={33} y={93} w={148} h={34} r={10} />
      <Callout x={206} y={30} w={104} lines={["Salvar em", "Arquivos"]} />
      <Arrow x1={232} y1={76} x2={186} y2={108} bend={-14} />
    </Art>
  );
}

/** Passo 6: de volta ao Bubbly, "Escolher o arquivo". */
function PickFile() {
  return (
    <Art>
      <Phone x={24} y={12} screen="#f8f7fc">
        <rect x={0} y={60} width={160} height={230} rx={16} fill="#ffffff" />
        <T x={12} y={86} size={11}>
          Importar clientes
        </T>
        <Bar x={12} y={96} w={110} h={6} />
        <rect x={12} y={116} width={136} height={30} rx={15} fill="var(--primary)" />
        <T x={80} y={135} size={9} anchor="middle" fill="#ffffff">
          Escolher o arquivo
        </T>
        <rect x={12} y={154} width={136} height={26} rx={10} fill="#f1eff8" />
      </Phone>
      <Ring x={33} y={125} w={142} h={34} r={17} />
      <Callout x={206} y={30} w={104} lines={["Contatos.vcf"]} />
      <Arrow x1={240} y1={60} x2={180} y2={128} bend={-16} />
    </Art>
  );
}

/** Permissão negada (app da loja): Ajustes › Bubbly › Contatos. */
function OpenAppSettings() {
  return (
    <Art>
      <Phone x={12} y={12} w={140} h={260}>
        <T x={65} y={42} size={11} anchor="middle">
          Ajustes
        </T>
        {[58, 86, 114, 142].map((y, i) => (
          <g key={y}>
            <rect x={10} y={y} width={14} height={14} rx={4} fill={i === 2 ? "var(--primary)" : "#dcd9e8"} />
            {i === 2 ? (
              <T x={30} y={y + 11} size={9}>
                Bubbly
              </T>
            ) : (
              <Bar x={30} y={y + 4} w={64} h={6} />
            )}
          </g>
        ))}
      </Phone>
      <Ring x={21} y={124} w={122} h={24} r={10} />
      <Badge x={21} y={124} n={1} />
      <Phone x={168} y={12} w={140} h={260}>
        <T x={65} y={42} size={11} anchor="middle">
          Bubbly
        </T>
        {[58, 86, 114].map((y, i) => (
          <g key={y}>
            <rect x={10} y={y} width={14} height={14} rx={4} fill={i === 0 ? "#8e8a9e" : "#dcd9e8"} />
            {i === 0 ? (
              <T x={30} y={y + 11} size={9}>
                Contatos
              </T>
            ) : (
              <Bar x={30} y={y + 4} w={64} h={6} />
            )}
          </g>
        ))}
      </Phone>
      <Ring x={177} y={68} w={122} h={24} r={10} />
      <Badge x={177} y={68} n={2} />
      <Arrow x1={146} y1={136} x2={176} y2={84} bend={10} />
    </Art>
  );
}

/** Safari/PWA no iPhone: exportar Todos os Contatos como .vcf e trazer o arquivo (6 passos, prancha C1). */
export const IPHONE_CONTACTS_STEPS: GuideStep[] = [
  {
    art: <OpenContacts />,
    text: (
      <>
        Abra os <b>Contatos</b> do iPhone, na aba <b>Contatos</b> da barra de baixo.
      </>
    ),
  },
  {
    art: <BackToLists />,
    text: (
      <>
        Toque em <b>‹</b>, no alto à esquerda, para abrir <b>Listas</b>.
      </>
    ),
  },
  {
    art: <HoldAll />,
    text: (
      <>
        Toque e segure <b>Todos os Contatos</b> até aparecer o menu.
      </>
    ),
  },
  {
    art: <ExportMenu />,
    text: (
      <>
        Toque em <b>Exportar</b>.
      </>
    ),
  },
  {
    art: <SaveToFiles />,
    text: (
      <>
        Toque em <b>Salvar em Arquivos</b>. O arquivo sai com a terminação .vcf.
      </>
    ),
  },
  {
    art: <PickFile />,
    text: (
      <>
        Volte aqui, toque em <b>Escolher o arquivo</b> e marque quem entra. Só quem você marcar é salvo.
      </>
    ),
  },
];

/** App da loja no iPhone com a permissão negada: onde liberar (1 passo). */
export const ALLOW_CONTACTS_STEPS: GuideStep[] = [
  {
    art: <OpenAppSettings />,
    text: (
      <>
        Abra os <b>Ajustes</b> do iPhone, toque em <b>Bubbly</b> e depois em <b>Contatos</b>.
      </>
    ),
  },
];
