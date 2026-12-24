// =============================================================================
// TURMA DO MATE AWARDS — LÓGICA DO JOGO
// Suporta:
//   - Demonstração local (bots simulam lobby, votos e respostas abertas)
//   - Ao vivo com Supabase Realtime (Presence + Broadcast, zero SQL necessário)
// =============================================================================

(function () {
  "use strict";

  const CFG = window.MATE_CONFIG;
  const PARTICIPANTES = CFG.participantes || [];
  const PERGUNTAS = CFG.perguntas || [];
  const TOTAL_PESSOAS = PARTICIPANTES.length;

  // Elementos principais
  const appEl = document.getElementById("app");
  const storiesBarEl = document.getElementById("storiesBar");
  const screenEl = document.getElementById("screen");
  const modeBadgeEl = document.getElementById("modeBadge");
  const modeBadgeTextEl = document.getElementById("modeBadgeText");
  const settingsModalEl = document.getElementById("settingsModal");
  const supabaseStatusBoxEl = document.getElementById("supabaseStatusBox");
  const toastEl = document.getElementById("toast");

  // Ilustrações vetoriais exportadas do KV Traço de roda no Figma.
  const CUIA_SVG = '<img class="mate-illustration" src="assets/cuia-traco-de-roda.svg" alt="" aria-hidden="true" />';
  const ESTRELA_SVG = '<img class="star-illustration" src="assets/estrela-traco-de-roda.svg" alt="" aria-hidden="true" />';

  // Persistência leve por aba (para sobreviver a reload)
  const CLIENT_ID = obterOuCriarClientId();
  const paramsUrl = new URLSearchParams(window.location.search);
  const salaInicial = sanitizarSala(paramsUrl.get("sala") || CFG.supabase.salaPadrao || "MATE26");

  // Estado central da aplicação
  const estado = {
    modo: "demo", // "demo" | "live"
    fase: "abertura", // abertura | lobby | votacao | contagem | revelacao | resumo
    sala: salaInicial,
    regras: {
      tempoMultiplaEscolhaSeg: Number(CFG.regras.tempoMultiplaEscolhaSeg) || 40,
      tempoRespostaAbertaSeg: Number(CFG.regras.tempoRespostaAbertaSeg) || 40,
      permitirAutovoto: CFG.regras.permitirAutovoto !== false,
      regraEmpate: CFG.regras.regraEmpate === "empate" ? "empate" : "sorteio",
      exigirOitoNoLobby: CFG.regras.exigirOitoNoLobby !== false
    },
    roles2026: Array.isArray(CFG.roles2026) ? [...CFG.roles2026].filter(Boolean) : [],

    // Identidade do jogador atual
    meuParticipantId: null,
    souAnfitriao: false,

    // Lobby / Presença: participantId -> { clientId, participantId, isHost, joinedAt, isBot }
    ocupantes: {},

    // Partida atual
    indicePergunta: 0,
    endsAt: 0,
    duracaoMs: 15000,
    meuEnvio: null, // { choice, text } quando já respondeu
    respostasRodada: {}, // voterId -> { voterId, choice, text, sentAt }
    resultados: [], // array indexado por indicePergunta
    contagemNumero: 3,

    // Rede Supabase
    supabaseClient: null,
    canal: null,
    conectadoRealtime: false
  };

  let timerLoop = null;
  let timerContagem = null;
  let timersDemo = [];
  let toastTimeout = null;
  let storiesMontados = false;
  let fechandoRodada = false;

  // ===========================================================================
  // UTILITÁRIOS
  // ===========================================================================

  function obterOuCriarClientId() {
    try {
      const salvo = sessionStorage.getItem("mate_client_id");
      if (salvo) return salvo;
      const novo = "c_" + Math.random().toString(36).slice(2, 10) + "_" + Date.now().toString(36);
      sessionStorage.setItem("mate_client_id", novo);
      return novo;
    } catch {
      return "c_" + Math.random().toString(36).slice(2, 11);
    }
  }

  function sanitizarSala(valor) {
    return (valor || "MATE26")
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "")
      .slice(0, 16) || "MATE26";
  }

  function escapeHtml(texto) {
    return String(texto == null ? "" : texto)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function inicial(nome) {
    return (nome || "?").trim().charAt(0).toUpperCase();
  }

  function buscarParticipante(id) {
    return PARTICIPANTES.find((p) => p.id === id) || null;
  }

  function supabasePublicKey() {
    const key = CFG.supabase && (CFG.supabase.publishableKey || CFG.supabase.anonKey);
    return key ? String(key).trim() : "";
  }

  function supabaseConfigurado() {
    const url = (CFG.supabase && CFG.supabase.url ? CFG.supabase.url.trim() : "");
    const key = supabasePublicKey();
    return Boolean(
      url &&
      key &&
      url.startsWith("http") &&
      window.supabase &&
      typeof window.supabase.createClient === "function"
    );
  }

  function mostrarToast(mensagem) {
    toastEl.textContent = mensagem;
    toastEl.classList.add("show");
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      toastEl.classList.remove("show");
    }, 2400);
  }

  function limparTimers() {
    if (timerLoop) {
      clearInterval(timerLoop);
      timerLoop = null;
    }
    if (timerContagem) {
      clearTimeout(timerContagem);
      timerContagem = null;
    }
    timersDemo.forEach((id) => clearTimeout(id));
    timersDemo = [];
  }

  function definirTema(tema) {
    appEl.dataset.tema = tema || "abertura";
  }

  function animarTela(classesExtras = "") {
    screenEl.className = "screen" + (classesExtras ? " " + classesExtras : "");
    void screenEl.offsetWidth;
    screenEl.classList.add("enter");
  }

  function atualizarBadgeModo() {
    const aoVivo = estado.modo === "live";
    modeBadgeEl.classList.toggle("live", aoVivo);
    if (aoVivo) {
      modeBadgeTextEl.textContent = estado.conectadoRealtime
        ? `Ao vivo • ${estado.sala}`
        : `Conectando • ${estado.sala}`;
    } else {
      modeBadgeTextEl.textContent = "Demo local";
    }
  }

  function montarStoriesBase() {
    if (storiesMontados) return;
    storiesBarEl.innerHTML = PERGUNTAS.map(
      (_, i) => `<div class="story-seg" data-seg="${i}"><div class="story-seg-fill"></div></div>`
    ).join("");
    storiesMontados = true;
  }

  function atualizarStories(mostrar, progressoAtualPct = 0) {
    montarStoriesBase();
    storiesBarEl.classList.toggle("visible", mostrar);
    const segs = storiesBarEl.querySelectorAll(".story-seg");
    segs.forEach((seg, i) => {
      const fill = seg.firstElementChild;
      seg.classList.remove("done", "active");
      if (estado.fase === "resumo" || i < estado.indicePergunta) {
        seg.classList.add("done");
        fill.style.width = "100%";
      } else if (i === estado.indicePergunta && mostrar) {
        seg.classList.add("active");
        fill.style.width = `${Math.max(0, Math.min(100, progressoAtualPct))}%`;
      } else {
        fill.style.width = "0%";
      }
    });
  }

  // Avatar com foto (votação ou prêmio) + fallback seguro para inicial colorida
  function avatarHtml(p, usarFotoPremio = false, extraClass = "") {
    if (!p) return "";
    const src = usarFotoPremio ? p.fotoPremio : p.fotoVotacao;
    const alt = escapeHtml(p.nome);
    const ini = escapeHtml(inicial(p.nome));
    return `
      <div class="avatar-circle ${extraClass}" style="background:${escapeHtml(p.cor)}; color:${escapeHtml(p.corTexto || "#FFFFFF")}">
        <span class="avatar-initial">${ini}</span>
        ${src ? `<img src="${escapeHtml(src)}" alt="${alt}" loading="lazy" onload="this.parentElement.classList.add('img-ok')" onerror="this.remove()" />` : ""}
      </div>
    `;
  }

  function dispararConfete(intenso = true) {
    if (typeof window.confetti !== "function") return;
    const cores = ["#D9F94E", "#FF3B8D", "#FFC43D", "#E84A35", "#F5E6C8", "#426B38"];
    window.confetti({
      particleCount: intenso ? 95 : 40,
      spread: intenso ? 86 : 65,
      origin: { y: 0.56 },
      colors: cores
    });
    if (intenso) {
      setTimeout(() => {
        window.confetti({ particleCount: 55, angle: 60, spread: 62, origin: { x: 0.04, y: 0.65 }, colors: cores });
        window.confetti({ particleCount: 55, angle: 120, spread: 62, origin: { x: 0.96, y: 0.65 }, colors: cores });
      }, 240);
    }
  }

  // ===========================================================================
  // SUPABASE REALTIME (Presence + Broadcast)
  // ===========================================================================

  async function desconectarRealtime() {
    if (estado.canal && estado.supabaseClient) {
      try {
        await estado.supabaseClient.removeChannel(estado.canal);
      } catch {
        // ignora erro de cleanup
      }
    }
    estado.canal = null;
    estado.conectadoRealtime = false;
    atualizarBadgeModo();
  }

  async function conectarRealtime() {
    if (!supabaseConfigurado()) {
      mostrarToast("Configure URL e Anon Key no config.js");
      abrirModalConfig();
      return false;
    }

    await desconectarRealtime();
    estado.modo = "live";
    estado.conectadoRealtime = false;
    atualizarBadgeModo();

    if (!estado.supabaseClient) {
      estado.supabaseClient = window.supabase.createClient(
        CFG.supabase.url.trim(),
        supabasePublicKey()
      );
    }

    const canal = estado.supabaseClient.channel(`mate-awards:${estado.sala}`, {
      config: {
        broadcast: { self: true },
        presence: { key: CLIENT_ID }
      }
    });

    canal
      .on("presence", { event: "sync" }, () => {
        reconciliarPresenca(canal.presenceState());
      })
      .on("broadcast", { event: "round_start" }, ({ payload }) => {
        if (!payload) return;
        aplicarInicioRodada(payload);
      })
      .on("broadcast", { event: "vote_submit" }, ({ payload }) => {
        if (!payload) return;
        receberVoto(payload);
      })
      .on("broadcast", { event: "reveal_start" }, ({ payload }) => {
        if (!payload) return;
        aplicarRevelacaoRemota(payload);
      })
      .on("broadcast", { event: "summary_show" }, ({ payload }) => {
        if (!payload) return;
        estado.resultados = payload.resultados || estado.resultados;
        renderResumo();
      })
      .on("broadcast", { event: "game_reset" }, () => {
        reiniciarParaLobbyLocal();
      })
      .on("broadcast", { event: "settings_update" }, ({ payload }) => {
        if (!payload) return;
        if (payload.regras) estado.regras = { ...estado.regras, ...payload.regras };
        if (Array.isArray(payload.roles2026)) estado.roles2026 = payload.roles2026;
        if (estado.fase === "votacao" && PERGUNTAS[estado.indicePergunta]?.tipo === "opcoes") {
          renderVotacao(estado.indicePergunta, estado.endsAt, estado.duracaoMs);
        }
        mostrarToast("Regras atualizadas pelo anfitrião");
      })
      .on("broadcast", { event: "state_request" }, () => {
        if (estado.souAnfitriao && estado.fase !== "abertura") {
          enviarBroadcast("state_sync", {
            fase: estado.fase,
            indicePergunta: estado.indicePergunta,
            endsAt: estado.endsAt,
            duracaoMs: estado.duracaoMs,
            regras: estado.regras,
            roles2026: estado.roles2026,
            resultados: estado.resultados,
            respostasCount: Object.keys(estado.respostasRodada).length,
            votantes: Object.keys(estado.respostasRodada)
          });
        }
      })
      .on("broadcast", { event: "state_sync" }, ({ payload }) => {
        if (!payload || estado.souAnfitriao) return;
        if (payload.regras) estado.regras = payload.regras;
        if (Array.isArray(payload.roles2026)) estado.roles2026 = payload.roles2026;
        if (Array.isArray(payload.resultados)) estado.resultados = payload.resultados;
        if (payload.fase === "votacao" && estado.fase === "lobby") {
          aplicarInicioRodada({
            roundIndex: payload.indicePergunta,
            endsAt: payload.endsAt,
            duracaoMs: payload.duracaoMs,
            regras: payload.regras,
            roles2026: payload.roles2026
          });
        } else if (payload.fase === "summary" || payload.fase === "resumo") {
          renderResumo();
        }
      });

    estado.canal = canal;

    return new Promise((resolve) => {
      canal.subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          estado.conectadoRealtime = true;
          atualizarBadgeModo();
          await publicarPresenca();
          enviarBroadcast("state_request", { from: CLIENT_ID });
          mostrarToast(`Conectado na sala ${estado.sala}!`);
          resolve(true);
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          estado.conectadoRealtime = false;
          atualizarBadgeModo();
          mostrarToast("Erro ao conectar no Supabase. Confira as chaves.");
          resolve(false);
        }
      });
    });
  }

  async function publicarPresenca() {
    if (estado.modo !== "live" || !estado.canal || !estado.conectadoRealtime) return;
    try {
      await estado.canal.track({
        clientId: CLIENT_ID,
        participantId: estado.meuParticipantId,
        isHost: estado.souAnfitriao,
        joinedAt: estado._joinedAt || Date.now()
      });
    } catch {
      // ignora falha transitória
    }
  }

  function reconciliarPresenca(presenceState) {
    const lista = [];
    Object.values(presenceState || {}).forEach((arr) => {
      (arr || []).forEach((item) => {
        if (item && item.clientId) lista.push(item);
      });
    });

    // Ordena por quem entrou primeiro para resolver disputas pelo mesmo nome
    lista.sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0) || a.clientId.localeCompare(b.clientId));

    const novosOcupantes = {};
    let meuNomeConflitou = false;
    let hostEncontrado = null;

    lista.forEach((p) => {
      if (p.isHost && !hostEncontrado) hostEncontrado = p.clientId;
      if (!p.participantId) return;
      if (!novosOcupantes[p.participantId]) {
        novosOcupantes[p.participantId] = { ...p, isBot: false };
      } else if (p.clientId === CLIENT_ID) {
        meuNomeConflitou = true;
      }
    });

    estado.ocupantes = novosOcupantes;

    // Se outra pessoa garantiu meu nome primeiro, libera localmente e avisa
    if (meuNomeConflitou) {
      estado.meuParticipantId = null;
      mostrarToast("Esse nome acabou de ser escolhido por outro celular!");
      publicarPresenca();
    }

    // Se sou anfitrião mas existe outro anfitrião mais antigo, cede o controle
    if (estado.souAnfitriao && hostEncontrado && hostEncontrado !== CLIENT_ID) {
      estado.souAnfitriao = false;
      publicarPresenca();
    }

    if (estado.fase === "lobby") {
      renderLobby();
    }
  }

  function enviarBroadcast(evento, payload) {
    if (estado.modo !== "live" || !estado.canal || !estado.conectadoRealtime) return;
    estado.canal.send({
      type: "broadcast",
      event: evento,
      payload
    });
  }

  function temAnfitriaoAtivo() {
    if (estado.modo === "demo") return true;
    return Object.values(estado.ocupantes).some((o) => o.isHost) || estado.souAnfitriao;
  }

  // ===========================================================================
  // SIMULAÇÃO LOCAL (DEMONSTRAÇÃO)
  // ===========================================================================

  function iniciarEntradaDemoLobby() {
    timersDemo.forEach((id) => clearTimeout(id));
    timersDemo = [];

    const bots = PARTICIPANTES.filter((p) => p.id !== estado.meuParticipantId);
    bots.forEach((bot, idx) => {
      if (estado.ocupantes[bot.id]) return;
      const delay = 450 + idx * 650;
      const id = setTimeout(() => {
        if (estado.fase !== "lobby" || estado.modo !== "demo") return;
        if (!estado.ocupantes[bot.id]) {
          estado.ocupantes[bot.id] = {
            clientId: "bot_" + bot.id,
            participantId: bot.id,
            isHost: false,
            joinedAt: Date.now(),
            isBot: true
          };
          renderLobby();
        }
      }, delay);
      timersDemo.push(id);
    });
  }

  function completarOitoDemo() {
    if (!estado.meuParticipantId) {
      estado.meuParticipantId = PARTICIPANTES[0].id;
      estado.souAnfitriao = true;
    }
    PARTICIPANTES.forEach((p) => {
      if (!estado.ocupantes[p.id]) {
        estado.ocupantes[p.id] = {
          clientId: p.id === estado.meuParticipantId ? CLIENT_ID : "bot_" + p.id,
          participantId: p.id,
          isHost: p.id === estado.meuParticipantId,
          joinedAt: Date.now(),
          isBot: p.id !== estado.meuParticipantId
        };
      }
    });
    renderLobby();
    mostrarToast("Os 8 amigos entraram na demo!");
  }

  function agendarRespostasDemo(pergunta, roundIndex) {
    const bots = PARTICIPANTES.filter((p) => p.id !== estado.meuParticipantId);
    const duracao = estado.duracaoMs;
    const favorito = PARTICIPANTES[Math.floor(Math.random() * PARTICIPANTES.length)].id;
    const roleFavorito = estado.roles2026.length
      ? estado.roles2026[Math.floor(Math.random() * estado.roles2026.length)]
      : null;
    const poolAberta = [...((CFG.respostasDemo && CFG.respostasDemo[pergunta.id]) || [
      "Momento histórico da Turma do Mate!",
      "Essa ninguém esquece em 2026"
    ])];

    bots.forEach((bot, idx) => {
      const atraso = 700 + Math.floor(Math.random() * Math.max(1200, duracao - 2400));
      const tid = setTimeout(() => {
        if (estado.fase !== "votacao" || estado.indicePergunta !== roundIndex) return;
        if (pergunta.tipo === "pessoas") {
          let candidatos = PARTICIPANTES.map((p) => p.id);
          if (!estado.regras.permitirAutovoto) {
            candidatos = candidatos.filter((id) => id !== bot.id);
          }
          const escolheFav = Math.random() < 0.42 && candidatos.includes(favorito);
          const alvo = escolheFav ? favorito : candidatos[Math.floor(Math.random() * candidatos.length)];
          receberVoto({ roundIndex, voterId: bot.id, tipo: "pessoas", choice: alvo });
        } else if (pergunta.tipo === "opcoes" && estado.roles2026.length > 0) {
          const alvo = Math.random() < 0.48
            ? roleFavorito
            : estado.roles2026[Math.floor(Math.random() * estado.roles2026.length)];
          receberVoto({ roundIndex, voterId: bot.id, tipo: "opcoes", choice: alvo });
        } else if (pergunta.tipo === "aberta") {
          const frase = poolAberta[idx % poolAberta.length];
          receberVoto({ roundIndex, voterId: bot.id, tipo: "aberta", text: frase });
        }
      }, atraso);
      timersDemo.push(tid);
    });
  }

  // ===========================================================================
  // TELA 1: ABERTURA (Pôster Western Neon)
  // ===========================================================================

  function renderAbertura() {
    limparTimers();
    estado.fase = "abertura";
    definirTema("abertura");
    atualizarStories(false);
    atualizarBadgeModo();

    // Arco dos 8 retratos pequenos abaixo do título (distribuídos sem cobrir letras)
    const total = PARTICIPANTES.length;
    const arcoHtml = PARTICIPANTES.map((p, i) => {
      const t = (i / (total - 1)) * 2 - 1; // -1 .. +1
      const x = t * 147;
      const y = (1 - t * t) * -32 + 32; // arco em U suave
      const rot = t * 10;
      return `
        <div class="arc-item" style="transform: translate(${x.toFixed(1)}px, ${(-y).toFixed(1)}px) rotate(${rot.toFixed(1)}deg);">
          ${avatarHtml(p, false)}
        </div>
      `;
    }).join("");

    const supaOk = supabaseConfigurado();

    screenEl.innerHTML = `
      <div class="opening-layout">
        <header class="opening-head"><span>TURMA DO MATE</span><span class="edition-pill">EDIÇÃO ${escapeHtml(CFG.edicao)}</span></header>
        <section class="opening-main"><div class="opening-brand"><h1 class="opening-title">Mate Awards</h1><p>A premiação da turma</p></div><div class="opening-art"><div class="cuia-hero">${CUIA_SVG}</div></div></section>
        <footer class="opening-footer"><div class="opening-stats"><span>${TOTAL_PESSOAS} AMIGOS</span><span>${PERGUNTAS.length} CATEGORIAS</span></div><button class="btn opening-cta" id="btnComecar" type="button">Entrar no jogo</button><p>A RODA VAI COMEÇAR</p>
          <details class="opening-settings"><summary>Modo: ${estado.modo === "demo" ? "Demo local" : "Ao vivo"} · Configurar</summary><div class="mode-switch" role="group" aria-label="Modo de jogo"><button class="mode-pill ${estado.modo === "demo" ? "active" : ""}" id="btnModoDemo" type="button">Demo local</button><button class="mode-pill ${estado.modo === "live" ? "active" : ""}" id="btnModoLive" type="button">Ao vivo</button></div><p class="helper-note" id="aberturaNota">${estado.modo === "demo" ? "Os outros 7 amigos entram por simulação." : supaOk ? `Sala ${escapeHtml(estado.sala)} pronta para conectar.` : "Configure a conexão Supabase para jogar em celulares diferentes."}</p></details></footer>
      </div>
    `;
    animarTela("center");

    document.getElementById("btnModoDemo").addEventListener("click", async () => {
      await desconectarRealtime();
      estado.modo = "demo";
      renderAbertura();
    });

    document.getElementById("btnModoLive").addEventListener("click", () => {
      if (!supaOk) {
        mostrarToast("Falta configurar o Supabase no config.js");
        abrirModalConfig();
        return;
      }
      estado.modo = "live";
      renderAbertura();
    });

    document.getElementById("btnComecar").addEventListener("click", async () => {
      if (estado.modo === "live") {
        const ok = await conectarRealtime();
        if (!ok) return;
      } else {
        estado.ocupantes = {};
        estado.meuParticipantId = null;
        estado.souAnfitriao = true;
      }
      renderLobby();
    });
  }

  // ===========================================================================
  // TELA 2: LOBBY DE ESPERA (8 participantes + anfitrião)
  // ===========================================================================

  function renderLobby() {
    estado.fase = "lobby";
    definirTema("lobby");
    atualizarStories(false);
    atualizarBadgeModo();

    const conectados = Object.keys(estado.ocupantes).length;
    const pct = Math.round((conectados / TOTAL_PESSOAS) * 100);
    const falta = Math.max(0, TOTAL_PESSOAS - conectados);
    const podeIniciar = estado.regras.exigirOitoNoLobby ? conectados >= TOTAL_PESSOAS : conectados >= 1;
    const jaTemHost = temAnfitriaoAtivo();

    const cardsHtml = PARTICIPANTES.map((p) => {
      const ocupante = estado.ocupantes[p.id];
      const souEu = estado.meuParticipantId === p.id;
      const ocupadoPorOutro = Boolean(ocupante && !souEu);
      const classes = ["lobby-card"];
      if (ocupante) classes.push("is-online");
      if (souEu) classes.push("is-me");
      if (ocupadoPorOutro) classes.push("is-taken");

      const badges = [];
      if (souEu) badges.push(`<span class="tag-pill">Você</span>`);
      if (ocupante?.isHost || (souEu && estado.souAnfitriao)) badges.push(`<span class="tag-pill host">Anfitrião</span>`);
      else if (ocupante) badges.push(`<span class="tag-pill on">Online</span>`);

      return `
        <button class="${classes.join(" ")}" type="button" data-pid="${escapeHtml(p.id)}" ${ocupadoPorOutro ? "disabled" : ""}>
          ${avatarHtml(p, false)}
          <div class="lobby-card-info">
            <div class="lobby-card-name">${escapeHtml(p.nome)}</div>
            <div class="lobby-card-status">
              ${badges.length ? badges.join("") : "<span>Toque pra entrar</span>"}
            </div>
          </div>
        </button>
      `;
    }).join("");

    const linkConvite = `${window.location.origin}${window.location.pathname}?sala=${encodeURIComponent(estado.sala)}`;

    screenEl.innerHTML = `
      <div class="lobby-header">
        <span class="western-chip">★ Sala do Mate ★</span>
        <h1 class="lobby-title">Lobby da Turma</h1>
      </div>

      ${estado.modo === "live" ? `
        <div class="room-bar">
          <div>
            <div class="room-code-label">Código da sala</div>
            <div class="room-code-value">${escapeHtml(estado.sala)}</div>
          </div>
          <button class="room-share-btn" id="btnCopiarLink" type="button">Copiar link</button>
        </div>
      ` : ""}

      <div class="connected-box">
        <div class="connected-top">
          <span class="connected-count">${conectados} de ${TOTAL_PESSOAS} conectados</span>
          <span class="connected-hint">${falta === 0 ? "Roda completa!" : `Falta${falta === 1 ? "" : "m"} ${falta}`}</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill" style="width:${pct}%"></div>
        </div>
      </div>

      <div class="lobby-grid">${cardsHtml}</div>

      <div class="lobby-footer">
        ${!estado.meuParticipantId ? `
          <div class="waiting-banner">Escolha seu nome acima para entrar</div>
        ` : estado.souAnfitriao ? `
          <button class="btn" id="btnIniciarVotacao" type="button" ${podeIniciar ? "" : "disabled"}>
            ${podeIniciar ? "Começar votação" : `Aguardando ${falta} ${falta === 1 ? "amigo" : "amigos"}`}
          </button>
        ` : `
          <div class="waiting-banner">
            Aguardando o anfitrião<span class="waiting-dots"></span>
          </div>
        `}

        ${estado.modo === "live" && !jaTemHost && estado.meuParticipantId ? `
          <button class="btn btn-secondary" id="btnAssumirHost" type="button">Assumir como anfitrião</button>
        ` : ""}

        ${estado.modo === "demo" && conectados < TOTAL_PESSOAS ? `
          <button class="btn btn-secondary" id="btnCompletarDemo" type="button">Simular os 8 conectados agora</button>
        ` : ""}

        <button class="btn btn-ghost" id="btnVoltarAbertura" type="button">← Voltar à abertura</button>
      </div>
    `;

    // Bind de seleção de nome
    screenEl.querySelectorAll(".lobby-card").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pid = btn.dataset.pid;
        const ocupante = estado.ocupantes[pid];
        if (ocupante && ocupante.clientId !== CLIENT_ID && estado.meuParticipantId !== pid) {
          mostrarToast("Esse nome já está ocupado!");
          return;
        }

        // Remove vaga anterior se trocou de nome
        if (estado.meuParticipantId && estado.meuParticipantId !== pid) {
          delete estado.ocupantes[estado.meuParticipantId];
        }

        estado.meuParticipantId = pid;
        estado._joinedAt = Date.now();

        if (estado.modo === "demo") {
          estado.souAnfitriao = true;
          estado.ocupantes[pid] = {
            clientId: CLIENT_ID,
            participantId: pid,
            isHost: true,
            joinedAt: estado._joinedAt,
            isBot: false
          };
          renderLobby();
          iniciarEntradaDemoLobby();
        } else {
          // No modo ao vivo, primeiro sem host pode assumir (ou se já vier ?host=1)
          if (!Object.values(estado.ocupantes).some((o) => o.isHost) && !estado.souAnfitriao) {
            if (paramsUrl.get("host") === "1" || Object.keys(estado.ocupantes).length === 0) {
              estado.souAnfitriao = true;
            }
          }
          estado.ocupantes[pid] = {
            clientId: CLIENT_ID,
            participantId: pid,
            isHost: estado.souAnfitriao,
            joinedAt: estado._joinedAt,
            isBot: false
          };
          await publicarPresenca();
          renderLobby();
        }
      });
    });

    const btnCopiar = document.getElementById("btnCopiarLink");
    if (btnCopiar) {
      btnCopiar.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(linkConvite);
          mostrarToast("Link da sala copiado!");
        } catch {
          mostrarToast(`Compartilhe: ?sala=${estado.sala}`);
        }
      });
    }

    const btnHost = document.getElementById("btnAssumirHost");
    if (btnHost) {
      btnHost.addEventListener("click", async () => {
        estado.souAnfitriao = true;
        await publicarPresenca();
        renderLobby();
        mostrarToast("Você agora é o anfitrião!");
      });
    }

    const btnDemo = document.getElementById("btnCompletarDemo");
    if (btnDemo) btnDemo.addEventListener("click", completarOitoDemo);

    const btnIniciar = document.getElementById("btnIniciarVotacao");
    if (btnIniciar) {
      btnIniciar.addEventListener("click", () => {
        iniciarRodadaComoAnfitriao(0);
      });
    }

    document.getElementById("btnVoltarAbertura").addEventListener("click", async () => {
      await desconectarRealtime();
      renderAbertura();
    });
  }

  // ===========================================================================
  // TELA 3: VOTAÇÃO SINCRONIZADA (Pessoas, Opções e Aberta)
  // ===========================================================================

  function iniciarRodadaComoAnfitriao(indice) {
    const pergunta = PERGUNTAS[indice];
    if (!pergunta) {
      finalizarJogoComoAnfitriao();
      return;
    }
    const duracaoSeg = pergunta.tipo === "aberta"
      ? estado.regras.tempoRespostaAbertaSeg
      : estado.regras.tempoMultiplaEscolhaSeg;
    const duracaoMs = Math.max(5, duracaoSeg) * 1000;
    const endsAt = Date.now() + duracaoMs;

    const payload = {
      roundIndex: indice,
      endsAt,
      duracaoMs,
      regras: { ...estado.regras },
      roles2026: [...estado.roles2026]
    };

    if (estado.modo === "live") {
      enviarBroadcast("round_start", payload);
    } else {
      aplicarInicioRodada(payload);
    }
  }

  function aplicarInicioRodada(payload) {
    limparTimers();
    fechandoRodada = false;
    estado.indicePergunta = payload.roundIndex;
    estado.endsAt = payload.endsAt;
    estado.duracaoMs = payload.duracaoMs || 40000;
    if (payload.regras) estado.regras = { ...estado.regras, ...payload.regras };
    if (Array.isArray(payload.roles2026)) estado.roles2026 = [...payload.roles2026];
    estado.meuEnvio = null;
    estado.escolhaPendente = null;
    estado.respostasRodada = {};

    const pergunta = PERGUNTAS[estado.indicePergunta];
    renderVotacao(estado.indicePergunta, estado.endsAt, estado.duracaoMs);

    if (estado.modo === "demo") {
      agendarRespostasDemo(pergunta, estado.indicePergunta);
    }
  }

  function renderVotacao(indice, endsAt, duracaoMs) {
    estado.fase = "votacao";
    const pergunta = PERGUNTAS[indice];
    definirTema(pergunta.tema || "verde");
    atualizarStories(true, 0);

    const numFmt = String(indice + 1).padStart(2, "0");
    const totFmt = String(PERGUNTAS.length).padStart(2, "0");
    const totalRecebidos = Object.keys(estado.respostasRodada).length;

    let corpoHtml = "";
    let confirmacaoHtml = "";
    if (estado.escolhaPendente == null && estado.meuEnvio?.choice) estado.escolhaPendente = estado.meuEnvio.choice;

    if (pergunta.tipo === "pessoas") {
      const cards = PARTICIPANTES.map((p) => {
        const ehEu = p.id === estado.meuParticipantId;
        const travadoAutovoto = ehEu && !estado.regras.permitirAutovoto;
        const escolhido = (estado.escolhaPendente ?? estado.meuEnvio?.choice) === p.id;
        const classes = ["friend-btn"];
        if (escolhido) classes.push("selected");
        else if (estado.escolhaPendente ?? estado.meuEnvio) classes.push("dimmed");
        if (travadoAutovoto) classes.push("self-locked");

        return `
          <button
            class="${classes.join(" ")}"
            type="button"
            data-choice="${escapeHtml(p.id)}"
            ${travadoAutovoto ? "disabled" : ""}
          >
            ${ehEu ? `<span class="self-badge">Você</span>` : ""}
            ${avatarHtml(p, false)}
            <span class="friend-name">${escapeHtml(p.nome)}</span>
          </button>
        `;
      }).join("");
      corpoHtml = `<div class="friends-grid">${cards}</div>`;
      const votoMudou = !estado.meuEnvio || estado.escolhaPendente !== estado.meuEnvio.choice;
      confirmacaoHtml = `<button class="btn vote-confirm-btn" id="btnConfirmarVoto" type="button" ${!estado.escolhaPendente || !votoMudou ? "disabled" : ""}>${estado.meuEnvio ? (votoMudou ? "Confirmar alteração" : "Voto confirmado") : "Confirmar voto"}</button>`;
    } else if (pergunta.tipo === "opcoes") {
      if (estado.roles2026.length === 0) {
        corpoHtml = `
          <div class="missing-roles-card">
            <h3>⚠ Faltam os nomes dos rolês!</h3>
            <p>A pergunta 15 usa a lista <strong>roles2026</strong> em <code>config.js</code>, que ainda está vazia.</p>
            ${estado.souAnfitriao ? `
              <textarea id="quickRolesInput" class="open-textarea" style="min-height:84px; font-size:0.9rem;" placeholder="Cole um rolê por linha para testar agora..."></textarea>
              <button class="btn" id="btnSalvarRolesRapido" type="button">Liberar opções agora</button>
              <button class="btn btn-secondary" id="btnPularRoles" type="button">Pular esta rodada por enquanto</button>
            ` : `
              <p style="color:#34532B; font-weight:700;">Aguardando o anfitrião cadastrar ou pular esta rodada...</p>
            `}
          </div>
        `;
      } else {
        const opts = estado.roles2026.map((opt) => {
          const escolhido = (estado.escolhaPendente ?? estado.meuEnvio?.choice) === opt;
          const classes = ["option-btn"];
          if (escolhido) classes.push("selected");
          else if (estado.meuEnvio) classes.push("dimmed");
          return `
            <button class="${classes.join(" ")}" type="button" data-role="${escapeHtml(opt)}" ${""}>
              <span>${escapeHtml(opt)}</span>
              <span>${escolhido ? "✓" : "★"}</span>
            </button>
          `;
        }).join("");
        corpoHtml = `<div class="options-list">${opts}</div>`;
        const votoMudou = !estado.meuEnvio || estado.escolhaPendente !== estado.meuEnvio.choice;
        confirmacaoHtml = `<button class="btn vote-confirm-btn" id="btnConfirmarVoto" type="button" ${!estado.escolhaPendente || !votoMudou ? "disabled" : ""}>${estado.meuEnvio ? (votoMudou ? "Confirmar alteração" : "Voto confirmado") : "Confirmar voto"}</button>`;
      }
    } else if (pergunta.tipo === "aberta") {
      if (estado.meuEnvio) {
        corpoHtml = `
          <div class="open-box">
            <div class="open-sent-card">
              <span class="western-chip">✓ Resposta enviada</span>
              <p class="quote">“${escapeHtml(estado.meuEnvio.text)}”</p>
            </div>
          </div>
        `;
      } else {
        corpoHtml = `
          <div class="open-box">
            <textarea
              id="openAnswerInput"
              class="open-textarea"
              maxlength="160"
              placeholder="${escapeHtml(pergunta.placeholder || "Escreva sua resposta...")}"
            ></textarea>
            <div class="char-counter"><span id="charCount">0</span>/160</div>
            <button class="btn" id="btnEnviarAberta" type="button">Enviar resposta</button>
          </div>
        `;
      }
    }

    const semRoles = pergunta.tipo === "opcoes" && estado.roles2026.length === 0;
    const statusTexto = textoStatusVotacao(pergunta, totalRecebidos);

    screenEl.innerHTML = `
      <div class="vote-top">
        <span class="q-counter">${numFmt} / ${totFmt}</span>
        <span class="timer-pill" id="timerPill">⏱ <span id="timerNum">--</span>s</span>
      </div>
      <div class="question-meta">
        <span class="cat-ribbon">${escapeHtml(pergunta.categoria)}</span>
        ${pergunta.tipo === "aberta" ? `<span class="western-chip" style="font-size:0.65rem; padding:3px 9px;">Resposta aberta</span>` : ""}
      </div>
      <h2 class="question-text">${escapeHtml(pergunta.texto)}</h2>
      <div class="timer-track"><div class="timer-fill" id="timerFill"></div></div>
      ${corpoHtml}
      ${confirmacaoHtml}
      <div class="vote-status-bar">
        <div class="vote-status ${estado.meuEnvio && (pergunta.tipo === "aberta" || estado.escolhaPendente === estado.meuEnvio.choice) ? "confirmed" : ""}" id="voteStatus">${statusTexto}</div>
        ${estado.souAnfitriao && !semRoles ? `
          <button class="btn btn-ghost" id="btnEncerrarAgora" type="button">Encerrar rodada agora</button>
        ` : ""}
      </div>
    `;
    animarTela();

    // Eventos de voto (pessoas)
    screenEl.querySelectorAll("[data-choice]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (estado.fase !== "votacao") return;
        estado.escolhaPendente = btn.dataset.choice;
        renderVotacao(indice, endsAt, duracaoMs);
      });
    });

    // Eventos de voto (opções / rolês)
    screenEl.querySelectorAll("[data-role]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (estado.fase !== "votacao") return;
        estado.escolhaPendente = btn.dataset.role;
        renderVotacao(indice, endsAt, duracaoMs);
      });
    });

    const btnConfirmarVoto = document.getElementById("btnConfirmarVoto");
    if (btnConfirmarVoto) {
      btnConfirmarVoto.addEventListener("click", () => {
        if (estado.fase !== "votacao" || !estado.escolhaPendente) return;
        if (estado.meuEnvio && estado.meuEnvio.choice === estado.escolhaPendente) return;
        const tipo = pergunta.tipo === "opcoes" ? "opcoes" : "pessoas";
        registrarMeuEnvio({ tipo, choice: estado.escolhaPendente });
        if (estado.fase === "votacao") renderVotacao(indice, endsAt, duracaoMs);
      });
    }

    // Cadastro rápido de rolês na hora (pergunta 15 vazia)
    const btnQuickRoles = document.getElementById("btnSalvarRolesRapido");
    if (btnQuickRoles) {
      btnQuickRoles.addEventListener("click", () => {
        const raw = document.getElementById("quickRolesInput").value;
        const lista = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 8);
        if (lista.length < 2) {
          mostrarToast("Coloque pelo menos 2 rolês (um por linha)");
          return;
        }
        estado.roles2026 = lista;
        if (estado.modo === "live") {
          enviarBroadcast("settings_update", { roles2026: lista });
        }
        iniciarRodadaComoAnfitriao(indice);
      });
    }

    const btnPularRoles = document.getElementById("btnPularRoles");
    if (btnPularRoles) {
      btnPularRoles.addEventListener("click", () => {
        fechandoRodada = true;
        limparTimers();
        const result = {
          tipo: "opcoes_pendente",
          pergunta,
          respostas: []
        };
        dispararRevelacaoComoAnfitriao(indice, result);
      });
    }

    // Resposta aberta
    const openInput = document.getElementById("openAnswerInput");
    const charCount = document.getElementById("charCount");
    const btnEnviarAberta = document.getElementById("btnEnviarAberta");
    if (openInput && charCount) {
      openInput.addEventListener("input", () => {
        charCount.textContent = String(openInput.value.length);
      });
    }
    if (btnEnviarAberta && openInput) {
      btnEnviarAberta.addEventListener("click", () => {
        const text = openInput.value.trim();
        if (!text) {
          mostrarToast("Escreve uma resposta antes de enviar!");
          return;
        }
        registrarMeuEnvio({ tipo: "aberta", text });
        renderVotacao(indice, endsAt, duracaoMs);
      });
    }

    // Botão do anfitrião para encerrar antes do fim do cronômetro
    const btnEncerrar = document.getElementById("btnEncerrarAgora");
    if (btnEncerrar) {
      btnEncerrar.addEventListener("click", () => {
        if (fechandoRodada) return;
        fecharRodadaComoAnfitriao();
      });
    }

    // Cronômetro sincronizado via timestamp endsAt
    iniciarLoopTimer(endsAt, duracaoMs, semRoles);
  }

  function textoStatusVotacao(pergunta, totalRecebidos) {
    if (pergunta.tipo === "opcoes" && estado.roles2026.length === 0) {
      return "Aguardando cadastro dos rolês";
    }
    if (estado.meuEnvio) {
      if (pergunta.tipo !== "aberta" && estado.escolhaPendente && estado.escolhaPendente !== estado.meuEnvio.choice) {
        return "Nova escolha selecionada • confirme para atualizar";
      }
      const rotulo = pergunta.tipo === "aberta" ? "Resposta enviada!" : "Voto registrado!";
      return `${rotulo} • ${totalRecebidos}/${TOTAL_PESSOAS}`;
    }
    if (pergunta.tipo !== "aberta" && estado.escolhaPendente) {
      return `Escolha selecionada • confirme seu voto`;
    }
    if (pergunta.tipo === "aberta") {
      return `1 envio por pessoa • ${totalRecebidos}/${TOTAL_PESSOAS} enviaram`;
    }
    return `Toque para votar • ${totalRecebidos}/${TOTAL_PESSOAS} votaram`;
  }

  function registrarMeuEnvio({ tipo, choice, text }) {
    const voterId = estado.meuParticipantId || PARTICIPANTES[0].id;
    estado.meuEnvio = { tipo, choice, text };
    const payload = {
      roundIndex: estado.indicePergunta,
      voterId,
      tipo,
      choice: choice || null,
      text: text || null,
      sentAt: Date.now()
    };
    receberVoto(payload);
    if (estado.modo === "live") {
      enviarBroadcast("vote_submit", payload);
    }
  }

  function receberVoto(payload) {
    if (payload.roundIndex !== estado.indicePergunta) return;
    if (!payload.voterId) return;
    // Mantém um único registro por participante e permite confirmar uma troca de voto.
    estado.respostasRodada[payload.voterId] = payload;

    const statusEl = document.getElementById("voteStatus");
    const pergunta = PERGUNTAS[estado.indicePergunta];
    if (statusEl && pergunta && estado.fase === "votacao") {
      statusEl.textContent = textoStatusVotacao(pergunta, Object.keys(estado.respostasRodada).length);
    }
    if (estado.souAnfitriao && Object.keys(estado.respostasRodada).length >= TOTAL_PESSOAS && !fechandoRodada) {
      fecharRodadaComoAnfitriao();
    }
  }

  function iniciarLoopTimer(endsAt, duracaoMs, pausado = false) {
    if (timerLoop) clearInterval(timerLoop);
    const timerNumEl = document.getElementById("timerNum");
    const timerFillEl = document.getElementById("timerFill");
    const timerPillEl = document.getElementById("timerPill");

    if (pausado) {
      if (timerNumEl) timerNumEl.textContent = "--";
      return;
    }

    const atualizar = () => {
      const restanteMs = Math.max(0, endsAt - Date.now());
      const restanteSeg = Math.ceil(restanteMs / 1000);
      const proporcao = Math.max(0, Math.min(1, restanteMs / duracaoMs));

      if (timerNumEl) timerNumEl.textContent = String(restanteSeg);
      if (timerFillEl) timerFillEl.style.transform = `scaleX(${proporcao})`;
      if (timerPillEl) timerPillEl.classList.toggle("urgent", restanteSeg <= 5);
      atualizarStories(true, Math.round((1 - proporcao) * 100));

      if (restanteMs <= 0) {
        clearInterval(timerLoop);
        timerLoop = null;
        if (estado.souAnfitriao && !fechandoRodada) {
          fecharRodadaComoAnfitriao();
        }
      }
    };

    atualizar();
    timerLoop = setInterval(atualizar, 150);
  }

  // ===========================================================================
  // APURAÇÃO E REVELAÇÃO SINCRONIZADA
  // ===========================================================================

  function fecharRodadaComoAnfitriao() {
    if (fechandoRodada) return;
    fechandoRodada = true;
    limparTimers();

    const indice = estado.indicePergunta;
    const pergunta = PERGUNTAS[indice];
    const respostas = Object.values(estado.respostasRodada);
    let result = null;

    if (pergunta.tipo === "aberta") {
      result = {
        tipo: "aberta",
        pergunta,
        respostas: respostas
          .filter((r) => r.text && r.text.trim())
          .map((r) => ({ voterId: r.voterId, text: r.text.trim() }))
      };
    } else if (pergunta.tipo === "opcoes") {
      if (estado.roles2026.length === 0) {
        result = { tipo: "opcoes_pendente", pergunta, respostas: [] };
      } else {
        const contagem = {};
        estado.roles2026.forEach((opt) => (contagem[opt] = 0));
        respostas.forEach((r) => {
          if (r.choice && contagem[r.choice] !== undefined) contagem[r.choice] += 1;
        });
        let max = -1;
        let empatados = [];
        Object.entries(contagem).forEach(([opt, qtd]) => {
          if (qtd > max) {
            max = qtd;
            empatados = [opt];
          } else if (qtd === max) {
            empatados.push(opt);
          }
        });
        const houveEmpate = empatados.length > 1 && max > 0;
        const vencedorTexto = houveEmpate && estado.regras.regraEmpate === "sorteio"
          ? empatados[Math.floor(Math.random() * empatados.length)]
          : empatados[0];

        result = {
          tipo: "opcoes",
          pergunta,
          votos: Math.max(0, max),
          totalVotos: respostas.length,
          houveEmpate,
          regraEmpate: estado.regras.regraEmpate,
          empatados,
          vencedorTexto
        };
      }
    } else {
      // Múltipla escolha com os 8 amigos
      const contagem = {};
      PARTICIPANTES.forEach((p) => (contagem[p.id] = 0));
      respostas.forEach((r) => {
        if (r.choice && contagem[r.choice] !== undefined) contagem[r.choice] += 1;
      });
      let max = -1;
      let empatadosIds = [];
      PARTICIPANTES.forEach((p) => {
        const qtd = contagem[p.id] || 0;
        if (qtd > max) {
          max = qtd;
          empatadosIds = [p.id];
        } else if (qtd === max) {
          empatadosIds.push(p.id);
        }
      });

      const houveEmpate = empatadosIds.length > 1;
      const vencedorId = houveEmpate && estado.regras.regraEmpate === "sorteio"
        ? empatadosIds[Math.floor(Math.random() * empatadosIds.length)]
        : empatadosIds[0];

      result = {
        tipo: "pessoas",
        pergunta,
        votos: Math.max(0, max),
        totalVotos: respostas.length,
        houveEmpate,
        regraEmpate: estado.regras.regraEmpate,
        empatadosIds,
        vencedorId,
        contagem: { ...contagem }
      };
    }

    dispararRevelacaoComoAnfitriao(indice, result);
  }

  function dispararRevelacaoComoAnfitriao(indice, result) {
    estado.resultados[indice] = result;
    const payload = {
      roundIndex: indice,
      result,
      resultados: estado.resultados,
      countdownStartAt: Date.now() + 120
    };
    if (estado.modo === "live") {
      enviarBroadcast("reveal_start", payload);
    } else {
      aplicarRevelacaoRemota(payload);
    }
  }

  function aplicarRevelacaoRemota(payload) {
    limparTimers();
    fechandoRodada = true;
    estado.indicePergunta = payload.roundIndex;
    if (Array.isArray(payload.resultados)) estado.resultados = payload.resultados;
    else estado.resultados[payload.roundIndex] = payload.result;

    const result = payload.result;
    if (result.tipo === "aberta" || result.tipo === "opcoes_pendente") {
      renderRevelacao(result);
    } else {
      iniciarContagem321(result);
    }
  }

  // ===========================================================================
  // TELA 4: CONTAGEM 3, 2, 1 (sincronizada)
  // ===========================================================================

  function iniciarContagem321(result) {
    estado.fase = "contagem";
    definirTema("contagem");
    atualizarStories(true, 100);

    let n = 3;
    const mostrar = () => {
      screenEl.innerHTML = `
        <div class="countdown-stage">
          <div class="countdown-burst"></div>
          <div class="countdown-stripe"></div>
          <div class="countdown-num">${n}</div>
          <div class="countdown-label">${n === 1 ? "Saiu o resultado!" : "Segura o chimarrão…"}</div>
        </div>
      `;
      screenEl.className = "screen center";

      if (n > 1) {
        n -= 1;
        timerContagem = setTimeout(mostrar, 880);
      } else {
        timerContagem = setTimeout(() => renderRevelacao(result), 880);
      }
    };
    mostrar();
  }

  // ===========================================================================
  // TELA 5: REVELAÇÃO (Campeão com foto especial ou mural de respostas abertas)
  // ===========================================================================

  function renderRevelacao(result) {
    estado.fase = "revelacao";
    const pergunta = result.pergunta || PERGUNTAS[estado.indicePergunta];
    definirTema(pergunta.tema || "verde");
    atualizarStories(true, 100);

    const ehUltima = estado.indicePergunta >= PERGUNTAS.length - 1;
    const numFmt = String(estado.indicePergunta + 1).padStart(2, "0");
    const totFmt = String(PERGUNTAS.length).padStart(2, "0");

    let mioloHtml = "";

    if (result.tipo === "pessoas") {
      const mostrarTodosEmpatados = result.houveEmpate && result.regraEmpate === "empate";
      const palavraVoto = result.votos === 1 ? "voto" : "votos";
      const contagemPodio = result.contagem || Object.fromEntries(PARTICIPANTES.map((p) => [p.id, p.id === result.vencedorId || (result.empatadosIds || []).includes(p.id) ? result.votos : 0]));
      const rankingPodio = PARTICIPANTES.map((p, ordem) => ({ participante: p, votos: Number(contagemPodio[p.id]) || 0, ordem }))
        .sort((a, b) => b.votos - a.votos || (a.participante.id === result.vencedorId ? -1 : b.participante.id === result.vencedorId ? 1 : a.ordem - b.ordem));
      const cardsPodioHtml = rankingPodio.filter((item) => item.participante.id !== result.vencedorId).slice(0, 2).map((item, i) => "<div class=\"podium-runner\"><span class=\"podium-place\">" + (i + 2) + "º</span>" + avatarHtml(item.participante, false, "podium-avatar") + "<span class=\"podium-runner-name\">" + escapeHtml(item.participante.nome) + "</span><span class=\"podium-runner-votes\">" + item.votos + " " + (item.votos === 1 ? "voto" : "votos") + "</span></div>").join("");
      const podiumHtml = "<div class=\"podium-runners\" aria-label=\"Segundo e terceiro lugares\">" + cardsPodioHtml + "</div>";

      if (mostrarTodosEmpatados) {
        const empatados = result.empatadosIds.map(buscarParticipante).filter(Boolean);
        mioloHtml = `
          <span class="cat-ribbon">${numFmt}/${totFmt} • ${escapeHtml(pergunta.categoria)}</span>
          <h2 class="question-text" style="margin-top:8px;">${escapeHtml(pergunta.texto)}</h2>
          <div class="tie-banner">Empate declarado! Todos os empatados levam a cuia de ouro.</div>
          <div class="tie-avatars">
            ${empatados.map((p) => avatarHtml(p, true)).join("")}
          </div>
          <div class="winner-name">${empatados.map((p) => escapeHtml(p.nome)).join(" & ")}</div>
          <div class="winner-votes">★ ${result.votos} ${palavraVoto} cada ★</div>
        `;
      } else {
        const vencedor = buscarParticipante(result.vencedorId) || PARTICIPANTES[0];
        const nomesEmpate = (result.empatadosIds || []).map((id) => buscarParticipante(id)?.nome).filter(Boolean);
        mioloHtml = `
          <span class="cat-ribbon">${numFmt}/${totFmt} • ${escapeHtml(pergunta.categoria)}</span>
          <h2 class="question-text" style="margin-top:8px; margin-bottom:6px;">${escapeHtml(pergunta.texto)}</h2>
          <div class="stamp-frame">
            <div class="stamp-seal">${result.houveEmpate ? "Sorteado no empate" : "Troféu Mate de Ouro"}</div>
            ${avatarHtml(vencedor, true)}
            <div class="stamp-cuia">${CUIA_SVG}</div>
          </div>
          <div class="winner-name">${escapeHtml(vencedor.nome)}</div>
          <div class="winner-votes">★ ${result.votos} de ${result.totalVotos} votos ★</div>
          ${podiumHtml}
          ${result.houveEmpate ? `<div class="tie-banner">Empate entre ${escapeHtml(nomesEmpate.join(", "))} • Vencedor definido por sorteio.</div>` : ""}
        `;
      }
      dispararConfete(true);
    } else if (result.tipo === "opcoes") {
      const mostrarTodos = result.houveEmpate && result.regraEmpate === "empate";
      const palavraVoto = result.votos === 1 ? "voto" : "votos";
      const titulo = mostrarTodos ? result.empatados.join(" & ") : result.vencedorTexto;
      mioloHtml = `
        <span class="cat-ribbon">${numFmt}/${totFmt} • ${escapeHtml(pergunta.categoria)}</span>
        <h2 class="question-text" style="margin-top:8px;">${escapeHtml(pergunta.texto)}</h2>
        <div class="role-winner-card">
          <div class="stamp-seal">${result.houveEmpate ? (mostrarTodos ? "Empate!" : "Sorteado!") : "Rolê campeão"}</div>
          <div class="role-winner-title">${escapeHtml(titulo || "Sem votos")}</div>
          <div class="stamp-cuia">${CUIA_SVG}</div>
        </div>
        <div class="winner-votes">★ ${result.votos} de ${result.totalVotos} votos ★</div>
        ${result.houveEmpate && !mostrarTodos ? `<div class="tie-banner">Empate entre ${escapeHtml(result.empatados.join(", "))} • Vencedor sorteado.</div>` : ""}
      `;
      dispararConfete(true);
    } else if (result.tipo === "opcoes_pendente") {
      mioloHtml = `
        <span class="cat-ribbon">${numFmt}/${totFmt} • ${escapeHtml(pergunta.categoria)}</span>
        <h2 class="question-text" style="margin-top:8px;">${escapeHtml(pergunta.texto)}</h2>
        <div class="missing-roles-card" style="width:100%;">
          <h3>Rodada pulada</h3>
          <p>Faltam cadastrar os nomes dos rolês em <strong>config.js</strong> (<code>roles2026</code>) ou no botão ⚙ Regras.</p>
        </div>
      `;
    } else {
      // Pergunta aberta: mural legível sem inventar vencedor
      const cards = (result.respostas || []).map((r) => {
        const autor = buscarParticipante(r.voterId);
        return `
          <div class="answer-card">
            <div class="answer-card-head">
              ${autor ? avatarHtml(autor, false) : ""}
              <span class="answer-author">${escapeHtml(autor ? autor.nome : "Participante")}</span>
            </div>
            <div class="answer-body">“${escapeHtml(r.text)}”</div>
          </div>
        `;
      }).join("");

      mioloHtml = `
        <span class="cat-ribbon">${numFmt}/${totFmt} • ${escapeHtml(pergunta.categoria)}</span>
        <h2 class="question-text" style="margin-top:8px;">${escapeHtml(pergunta.texto)}</h2>
        <span class="western-chip" style="margin-bottom:6px;">Respostas da turma (sem vencedor)</span>
        <div class="answers-mural">
          ${cards || `<div class="missing-roles-card"><p>Nenhuma resposta foi enviada a tempo.</p></div>`}
        </div>
      `;
      dispararConfete(false);
    }

    screenEl.innerHTML = `
      <div class="reveal-wrap">
        ${mioloHtml}
        <div class="reveal-actions">
          ${estado.souAnfitriao ? `
            <button class="btn" id="btnProximaRodada" type="button">
              ${ehUltima ? "Ver resumo final" : "Próxima rodada →"}
            </button>
          ` : `
            <div class="waiting-banner">Aguardando o anfitrião<span class="waiting-dots"></span></div>
          `}
        </div>
      </div>
    `;
    animarTela();

    const btnProx = document.getElementById("btnProximaRodada");
    if (btnProx) {
      btnProx.addEventListener("click", () => {
        if (ehUltima) {
          finalizarJogoComoAnfitriao();
        } else {
          iniciarRodadaComoAnfitriao(estado.indicePergunta + 1);
        }
      });
    }
  }

  // ===========================================================================
  // TELA 6: RESUMO FINAL (todas as 19 categorias)
  // ===========================================================================

  function finalizarJogoComoAnfitriao() {
    if (estado.modo === "live") {
      enviarBroadcast("summary_show", { resultados: estado.resultados });
    } else {
      renderResumo();
    }
  }

  function renderResumo() {
    limparTimers();
    estado.fase = "resumo";
    definirTema("resumo");
    atualizarStories(true, 100);

    const itensHtml = PERGUNTAS.map((pergunta, i) => {
      const r = estado.resultados[i];
      const num = String(i + 1).padStart(2, "0");

      if (!r || r.tipo === "opcoes_pendente") {
        return `
          <div class="summary-item open-summary">
            <div class="summary-num">${num} • ${escapeHtml(pergunta.categoria)}</div>
            <div class="summary-q">${escapeHtml(pergunta.texto)}</div>
            <div style="font-size:0.8rem; opacity:0.78;">Rodada pendente (cadastrar rolês em config.js)</div>
          </div>
        `;
      }

      if (r.tipo === "aberta") {
        const frases = (r.respostas || []).slice(0, 8).map((item) => {
          const autor = buscarParticipante(item.voterId);
          return `<div><strong>${escapeHtml(autor ? autor.nome : "?")}:</strong> “${escapeHtml(item.text)}”</div>`;
        }).join("");
        return `
          <div class="summary-item open-summary">
            <div class="summary-num">${num} • ${escapeHtml(pergunta.categoria)} (aberta)</div>
            <div class="summary-q">${escapeHtml(pergunta.texto)}</div>
            <div class="summary-quotes">${frases || "<span>Sem respostas enviadas.</span>"}</div>
          </div>
        `;
      }

      if (r.tipo === "opcoes") {
        const titulo = r.houveEmpate && r.regraEmpate === "empate"
          ? r.empatados.join(" & ")
          : r.vencedorTexto;
        return `
          <div class="summary-item">
            <div class="avatar-circle" style="background:var(--amarelo); color:var(--tinta-escura);">★</div>
            <div class="summary-info">
              <div class="summary-num">${num} • ${escapeHtml(pergunta.categoria)}</div>
              <div class="summary-q">${escapeHtml(pergunta.texto)}</div>
              <div class="summary-w">${escapeHtml(titulo)} ${r.houveEmpate ? "(empate)" : ""}</div>
            </div>
            <span class="summary-votes">${r.votos} v</span>
          </div>
        `;
      }

      const vencedor = buscarParticipante(r.vencedorId) || PARTICIPANTES[0];
      const nomeExibido = r.houveEmpate && r.regraEmpate === "empate"
        ? r.empatadosIds.map((id) => buscarParticipante(id)?.nome).filter(Boolean).join(" & ")
        : vencedor.nome;

      return `
        <div class="summary-item">
          ${avatarHtml(vencedor, true)}
          <div class="summary-info">
            <div class="summary-num">${num} • ${escapeHtml(pergunta.categoria)}</div>
            <div class="summary-q">${escapeHtml(pergunta.texto)}</div>
            <div class="summary-w">${escapeHtml(nomeExibido)} ${r.houveEmpate ? "(empate)" : ""}</div>
          </div>
          <span class="summary-votes">${r.votos} v</span>
        </div>
      `;
    }).join("");

    screenEl.innerHTML = `
      <div style="text-align:center;">
        <span class="western-chip">★ Encerramento ★</span>
        <h1 class="lobby-title" style="margin-top:8px;">Campeões de ${escapeHtml(CFG.edicao)}</h1>
        <div class="rope-divider"></div>
      </div>
      <div class="summary-list">${itensHtml}</div>
      <div class="reveal-actions">
        ${estado.souAnfitriao ? `
          <button class="btn" id="btnJogarNovamente" type="button">Jogar de novo</button>
        ` : `
          <div class="waiting-banner">Aguardando o anfitrião<span class="waiting-dots"></span></div>
        `}
      </div>
    `;
    animarTela();
    dispararConfete(true);

    const btnAgain = document.getElementById("btnJogarNovamente");
    if (btnAgain) {
      btnAgain.addEventListener("click", () => {
        if (estado.modo === "live") {
          enviarBroadcast("game_reset", {});
        } else {
          reiniciarParaLobbyLocal();
        }
      });
    }
  }

  function reiniciarParaLobbyLocal() {
    limparTimers();
    fechandoRodada = false;
    estado.indicePergunta = 0;
    estado.resultados = [];
    estado.respostasRodada = {};
    estado.meuEnvio = null;
    renderLobby();
  }

  // ===========================================================================
  // MODAL DE REGRAS E CONFIGURAÇÃO
  // ===========================================================================

  function abrirModalConfig() {
    const ok = supabaseConfigurado();
    supabaseStatusBoxEl.className = "supabase-status" + (ok ? " ok" : "");
    supabaseStatusBoxEl.innerHTML = ok
      ? `<strong>Supabase configurado!</strong><br/>Sala atual: <code>${escapeHtml(estado.sala)}</code>. Escolha "Ao vivo" na abertura.`
      : `<strong>Supabase ainda pendente.</strong><br/>Para partida real entre celulares, preencha <code>url</code> e <code>publishableKey</code> em <code>window.MATE_CONFIG.supabase</code> no <code>index.html</code>. Enquanto isso, a <strong>Demo local</strong> funciona normalmente.`;

    document.getElementById("inputSala").value = estado.sala;
    document.getElementById("inputTempoMulti").value = estado.regras.tempoMultiplaEscolhaSeg;
    document.getElementById("inputTempoAberta").value = estado.regras.tempoRespostaAbertaSeg;
    document.getElementById("inputAutovoto").checked = estado.regras.permitirAutovoto;
    document.getElementById("inputExigirOito").checked = estado.regras.exigirOitoNoLobby;
    document.getElementById("inputEmpate").value = estado.regras.regraEmpate;
    document.getElementById("inputRoles").value = estado.roles2026.join("\n");

    settingsModalEl.classList.add("open");
  }

  function fecharModalConfig() {
    settingsModalEl.classList.remove("open");
  }

  document.getElementById("btnSettings").addEventListener("click", abrirModalConfig);
  document.getElementById("btnCloseSettings").addEventListener("click", fecharModalConfig);
  settingsModalEl.addEventListener("click", (e) => {
    if (e.target === settingsModalEl) fecharModalConfig();
  });

  document.getElementById("btnSaveSettings").addEventListener("click", async () => {
    const novaSala = sanitizarSala(document.getElementById("inputSala").value);
    const mudouSala = novaSala !== estado.sala;
    estado.sala = novaSala;
    estado.regras.tempoMultiplaEscolhaSeg = Math.max(5, Math.min(120, Number(document.getElementById("inputTempoMulti").value) || 40));
    estado.regras.tempoRespostaAbertaSeg = Math.max(10, Math.min(180, Number(document.getElementById("inputTempoAberta").value) || 40));
    estado.regras.permitirAutovoto = document.getElementById("inputAutovoto").checked;
    estado.regras.exigirOitoNoLobby = document.getElementById("inputExigirOito").checked;
    estado.regras.regraEmpate = document.getElementById("inputEmpate").value === "empate" ? "empate" : "sorteio";
    estado.roles2026 = document.getElementById("inputRoles").value
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);

    if (estado.modo === "live" && estado.conectadoRealtime && !mudouSala) {
      enviarBroadcast("settings_update", {
        regras: estado.regras,
        roles2026: estado.roles2026
      });
    } else if (estado.modo === "live" && mudouSala) {
      await conectarRealtime();
    }

    atualizarBadgeModo();
    fecharModalConfig();
    mostrarToast("Configurações salvas!");
    if (estado.fase === "lobby") renderLobby();
  });

  document.getElementById("btnResetToStart").addEventListener("click", async () => {
    fecharModalConfig();
    await desconectarRealtime();
    estado.modo = "demo";
    renderAbertura();
  });

  // Inicialização
  renderAbertura();
})();
