// =============================================================================
// TURMA DO MATE AWARDS — CONFIGURAÇÃO GERAL
// Edite apenas este arquivo para personalizar amigos, rolês, regras e Supabase.
// =============================================================================

window.MATE_CONFIG = {
  titulo: "Turma do Mate Awards",
  edicao: "2026",

  // ---------------------------------------------------------------------------
  // 1. SUPABASE REALTIME (para votação ao vivo entre celulares diferentes)
  // ---------------------------------------------------------------------------
  // Como obter:
  // 1) Crie um projeto gratuito em https://supabase.com
  // 2) Vá em Project Settings -> API
  // 3) Cole a "Project URL" em `url` e a chave pública `publishableKey`
  // 4) Publique esta pasta em um endereço HTTPS (Netlify Drop, Vercel, GitHub Pages)
  // Não é necessário criar tabelas nem rodar SQL: o jogo usa Realtime Presence + Broadcast.
  supabase: {
    url: "https://epodcuacwsmtnlcvknvp.supabase.co",
    publishableKey: "sb_publishable_JLhTY1r5CrFKSE2ZZGt3vQ_bzcwSY_d",
    salaPadrao: "MATE26"
  },

  // ---------------------------------------------------------------------------
  // 2. REGRAS DA PARTIDA (configuráveis também no painel "Regras" da interface)
  // ---------------------------------------------------------------------------
  regras: {
    tempoMultiplaEscolhaSeg: 40, // Tempo das perguntas de múltipla escolha (segundos)
    tempoRespostaAbertaSeg: 40,  // Tempo das perguntas de resposta aberta (segundos)
    permitirAutovoto: true,      // true = pode votar em si mesmo | false = bloqueia o próprio card
    regraEmpate: "sorteio",      // "sorteio" = sorteia entre empatados e avisa | "empate" = coroa todos os empatados
    exigirOitoNoLobby: true      // true = anfitrião só libera "Começar votação" quando 8/8 conectarem
  },

  // ---------------------------------------------------------------------------
  // 3. PARTICIPANTES E FOTOS (pasta ./fotos ao lado do index.html)
  //    - fotoVotacao aparece na votação e no lobby
  //    - fotoPremio aparece apenas na revelação do campeão
  //    - Se a foto não existir, a inicial do nome aparece sobre a cor da pessoa
  // ---------------------------------------------------------------------------
  participantes: [
    {
      id: "theo",
      nome: "Theo",
      cor: "#E84A35",
      corTexto: "#F5E6C8",
      fotoVotacao: "Fotos/Retratos-web/Theo.jpg",
      fotoPremio: "Fotos/Retratos-web/Theo.jpg"
    },
    {
      id: "henry",
      nome: "Henry",
      cor: "#426B38",
      corTexto: "#F5E6C8",
      fotoVotacao: "Fotos/Retratos-web/Henry.jpg",
      fotoPremio: "Fotos/Retratos-web/Henry.jpg"
    },
    {
      id: "maz",
      nome: "Maz",
      cor: "#FF3B8D",
      corTexto: "#FFFFFF",
      fotoVotacao: "Fotos/Retratos-web/Maz.jpg",
      fotoPremio: "Fotos/Retratos-web/Maz.jpg"
    },
    {
      id: "bruna",
      nome: "Bruna",
      cor: "#713F2A",
      corTexto: "#F5E6C8",
      fotoVotacao: "Fotos/Retratos-web/Bruna.jpg",
      fotoPremio: "Fotos/Retratos-web/Bruna.jpg"
    },
    {
      id: "juan",
      nome: "Juan",
      cor: "#FFC43D",
      corTexto: "#24140B",
      fotoVotacao: "Fotos/Retratos-web/Juan.jpg",
      fotoPremio: "Fotos/Retratos-web/Juan.jpg"
    },
    {
      id: "thais",
      nome: "Thais",
      cor: "#9D2CE8",
      corTexto: "#FFFFFF",
      fotoVotacao: "Fotos/Retratos-web/Thais.jpg",
      fotoPremio: "Fotos/Retratos-web/Thais.jpg"
    },
    {
      id: "marco",
      nome: "Marco",
      cor: "#0099A8",
      corTexto: "#FFFFFF",
      fotoVotacao: "Fotos/Retratos-web/Marco.jpg",
      fotoPremio: "Fotos/Retratos-web/Marco.jpg"
    },
    {
      id: "duda",
      nome: "Duda",
      cor: "#D9F94E",
      corTexto: "#1A240E",
      fotoVotacao: "Fotos/Retratos-web/Duda.jpg",
      fotoPremio: "Fotos/Retratos-web/Duda.jpg"
    }
  ],

  // ---------------------------------------------------------------------------
  // 4. OPÇÕES DA PERGUNTA 15 — "Qual foi o melhor rolê do ano?"
  //    Cadastre os nomes reais dos rolês aqui antes da festa.
  //    Exemplo: ["Churrasco na laje", "Viagem pra praia", "Noite do truco"]
  // ---------------------------------------------------------------------------
  roles2026: [],

  // ---------------------------------------------------------------------------
  // 5. AS 19 PERGUNTAS (na ordem exata de "Perguntas mate awards.md")
  //    Tipos:
  //      - "pessoas": múltipla escolha com os 8 amigos
  //      - "opcoes":  múltipla escolha usando a lista `roles2026`
  //      - "aberta":  campo de texto livre (1 envio por participante, sem vencedor)
  // ---------------------------------------------------------------------------
  perguntas: [
    // --- Quem é mais provável de... ---
    {
      id: "q1",
      categoria: "Quem é mais provável de...",
      texto: "Ser o primeiro a morrer num apocalipse zumbi?",
      tipo: "pessoas",
      tema: "verde"
    },
    {
      id: "q2",
      categoria: "Quem é mais provável de...",
      texto: "Quem sairia na mão com um canguru e ainda ganharia?",
      tipo: "pessoas",
      tema: "vermelho"
    },
    {
      id: "q3",
      categoria: "Quem é mais provável de...",
      texto: "Ir preso?",
      tipo: "pessoas",
      tema: "rosa"
    },
    {
      id: "q4",
      categoria: "Quem é mais provável de...",
      texto: "Dar uma desculpa falsa pra fugir de um rolê?",
      tipo: "pessoas",
      tema: "lima"
    },
    {
      id: "q5",
      categoria: "Quem é mais provável de...",
      texto: "Chegar mais atrasado?",
      tipo: "pessoas",
      tema: "couro"
    },

    // --- Os prêmios clássicos ---
    {
      id: "q6",
      categoria: "Os prêmios clássicos",
      texto: "Quem dá os melhores conselhos?",
      tipo: "pessoas",
      tema: "amarelo"
    },
    {
      id: "q7",
      categoria: "Os prêmios clássicos",
      texto: "Quem dá os piores conselhos?",
      tipo: "pessoas",
      tema: "vermelho"
    },
    {
      id: "q8",
      categoria: "Os prêmios clássicos",
      texto: "Quem mais acertou no visual em 2026?",
      tipo: "pessoas",
      tema: "rosa"
    },
    {
      id: "q9",
      categoria: "Os prêmios clássicos",
      texto: "Terrorista da moda 2026: quem cometeu os piores crimes no look?",
      tipo: "pessoas",
      tema: "lima"
    },
    {
      id: "q10",
      categoria: "Os prêmios clássicos",
      texto: "Quem tira as melhores fotos?",
      tipo: "pessoas",
      tema: "verde"
    },
    {
      id: "q11",
      categoria: "Os prêmios clássicos",
      texto: "Quem tem o pior gosto pra namorado ou namorada?",
      tipo: "pessoas",
      tema: "couro"
    },

    // --- Situacionais ---
    {
      id: "q12",
      categoria: "Situacionais",
      texto: "Quem você não deixaria cuidar do seu filho?",
      tipo: "pessoas",
      tema: "vermelho"
    },
    {
      id: "q13",
      categoria: "Situacionais",
      texto: "Quem te ligaria no meio do date com uma emergência falsa?",
      tipo: "pessoas",
      tema: "amarelo"
    },
    {
      id: "q14",
      categoria: "Situacionais",
      texto: "Quem mais ia passar vergonha num primeiro encontro?",
      tipo: "pessoas",
      tema: "rosa"
    },

    // --- Do nosso grupo ---
    {
      id: "q15",
      categoria: "Do nosso grupo",
      texto: "Qual foi o melhor rolê do ano?",
      tipo: "opcoes",
      tema: "verde"
    },
    {
      id: "q16",
      categoria: "Do nosso grupo",
      texto: "Qual foi a melhor piada interna?",
      tipo: "aberta",
      placeholder: "Escreve aquela piada que só a turma entende...",
      tema: "couro"
    },
    {
      id: "q17",
      categoria: "Do nosso grupo",
      texto: "Qual passou a maior vergonha do ano?",
      tipo: "aberta",
      placeholder: "Conta o momento mais constrangedor de 2026...",
      tema: "vermelho"
    },
    {
      id: "q18",
      categoria: "Do nosso grupo",
      texto: "Quem mais surpreendeu em 2026?",
      tipo: "pessoas",
      tema: "lima"
    },
    {
      id: "q19",
      categoria: "Do nosso grupo",
      texto: "Qual foi a melhor frase do ano?",
      tipo: "aberta",
      placeholder: "Manda a frase que entrou pra história da roda...",
      tema: "rosa"
    }
  ],

  // Respostas engraçadas usadas apenas na DEMONSTRAÇÃO LOCAL para perguntas abertas
  respostasDemo: {
    q16: [
      "O dia que a bomba entupiu três vezes seguidas",
      "A teoria do canguru lutador no churrasco",
      "\"Tô saindo agora\" (ainda estava de toalha)",
      "O áudio de 7 minutos só pra perguntar a hora",
      "\"Só mais um mate que eu vou embora\"",
      "A planilha secreta de rolês furados",
      "O GPS mandando a gente pra estrada de terra",
      "A foto tremida que virou figurinha oficial"
    ],
    q17: [
      "Mandou áudio de fofoca no grupo errado",
      "Tropeçou na frente do date e ainda acenou",
      "Chamou o garçom de pai na mesa inteira",
      "Derrubou o chimarrão no próprio tênis branco",
      "Deu boa noite às 14h num evento sério",
      "Respondeu story antigo sem querer",
      "Confundiu o carro e tentou abrir o de um estranho",
      "Esqueceu o nome da pessoa no meio do parabéns"
    ],
    q19: [
      "\"Se é pra atrasar, que seja com estilo\"",
      "\"Não sou teimoso, só insisto no erro\"",
      "\"Confia em mim que vai dar bom\" (não deu)",
      "\"Trouxe a erva, esqueci a térmica\"",
      "\"Hoje eu vou cedo\" — saiu às 4h",
      "\"Isso aí na minha mão é talento\"",
      "\"Manda a localização que eu chego amanhã\"",
      "\"Prometo que é a última cuia\""
    ]
  }
};
