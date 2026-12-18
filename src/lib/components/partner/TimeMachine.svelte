<script lang="ts">
  import { browser } from '$app/environment';
  import { goto } from '$app/navigation';
  import { createRepository } from '$lib/services/repository';
  import type {
    TimeMachine,
    TimeMachineAnswer,
    TimeMachineLink,
    TimeMachineMedia,
    TimeMachineQuestion
  } from '$lib/types';
  import {
    TIME_MACHINE_PHASE_LABELS,
    daysUntilDate,
    formatTimeMachineDate,
    getOpeningCountdownLabel,
    getPhaseCountdownLabel,
    getTimeMachineAlert,
    getTimeMachinePhase,
    todayISODate
  } from '$lib/utils/timeMachine';
  import { compressPhotoToWebp, compressVideoToWebm, MediaUserError } from '$lib/utils/mediaCompression';

  interface Props {
    userId: string;
  }

  let { userId }: Props = $props();
  const repo = $derived(createRepository(userId));
  const today = todayISODate();

  let loading = $state(true);
  let initialized = $state(false);
  let partnerId = $state<string | null>(null);
  let partnerEmail = $state('');
  const partnerLabel = $derived(partnerEmail ? partnerEmail.replace(/@.*/, '') : 'Tu pareja');

  let machines = $state<TimeMachine[]>([]);
  let selectedId = $state<string | null>(null);
  const selectedMachine = $derived(machines.find((machine) => machine.id === selectedId) ?? null);
  const selectedPhase = $derived(selectedMachine ? getTimeMachinePhase(selectedMachine, today) : null);
  const selectedAlert = $derived(selectedMachine ? getTimeMachineAlert(selectedMachine, today) : null);
  const editable = $derived(selectedPhase === 'editable');
  const opened = $derived(selectedPhase === 'opened');
  const canManageMachine = $derived(selectedPhase === 'upcoming' || selectedPhase === 'editable');

  let showMachineForm = $state(false);
  let editingMachine = $state<TimeMachine | null>(null);
  let machineName = $state('');
  let machineDescription = $state('');
  let machineStart = $state('');
  let machineSeal = $state('');
  let machineOpen = $state('');
  let machineError = $state('');
  let savingMachine = $state(false);

  let contentLoading = $state(false);
  let contentTab = $state<'questions' | 'media' | 'links'>('questions');
  let contentError = $state('');
  let questions = $state<TimeMachineQuestion[]>([]);
  let answers = $state<TimeMachineAnswer[]>([]);
  let media = $state<TimeMachineMedia[]>([]);
  let links = $state<TimeMachineLink[]>([]);
  let mediaUrls = $state<Record<string, string>>({});
  let answerDrafts = $state<Record<string, string>>({});

  let showQuestionForm = $state(false);
  let newQuestion = $state('');
  let newAnswer = $state('');
  let questionError = $state('');
  let savingQuestion = $state(false);
  let savingAnswerId = $state<string | null>(null);

  let mediaInput = $state<HTMLInputElement | null>(null);
  let mediaFile = $state<File | null>(null);
  let mediaCaption = $state('');
  let uploadingMedia = $state(false);
  let uploadStatus = $state('');
  let uploadProgress = $state(0);
  let uploadProcessedTime = $state(0);
  let uploadDuration = $state(0);
  let uploadCanCancel = $state(false);
  let uploadController: AbortController | null = null;

  let showLinkForm = $state(false);
  let editingLink = $state<TimeMachineLink | null>(null);
  let linkUrl = $state('');
  let linkTitle = $state('');
  let linkDescription = $state('');
  let linkImage = $state('');
  let linkError = $state('');
  let fetchingLink = $state(false);
  let savingLink = $state(false);
  let linkFetchTimer: ReturnType<typeof setTimeout> | null = null;

  $effect(() => {
    if (userId && !initialized) {
      initialized = true;
      void init();
    }
  });

  async function init() {
    loading = true;
    try {
      const profile = await repo.partner.getProfile();
      partnerId = profile?.partner_id ?? null;
      if (partnerId) {
        const partner = await repo.partner.getPartnerProfile();
        partnerEmail = partner?.email ?? '';
        await loadMachines();
        if (browser) {
          const machineParam = new URL(window.location.href).searchParams.get('machine');
          const found = machines.find((machine) => machine.id === machineParam);
          if (found) await openMachine(found);
        }
      }
    } catch (error) {
      console.error('Error loading time machines:', error);
    } finally {
      loading = false;
    }
  }

  async function loadMachines() {
    const { data, error } = await repo.timeMachines.list();
    if (error) console.error('Error loading time machines:', error);
    machines = data || [];
  }

  function syncMachineParam(id: string | null) {
    if (!browser) return;
    const url = new URL(window.location.href);
    if (id) url.searchParams.set('machine', id);
    else url.searchParams.delete('machine');
    window.history.replaceState(window.history.state, '', url);
  }

  function clearContent() {
    questions = [];
    answers = [];
    media = [];
    links = [];
    mediaUrls = {};
    answerDrafts = {};
    contentError = '';
    questionError = '';
    showQuestionForm = false;
    newQuestion = '';
    newAnswer = '';
  }

  async function openMachine(machine: TimeMachine) {
    selectedId = machine.id ?? null;
    syncMachineParam(selectedId);
    contentTab = 'questions';
    clearContent();
    const phase = getTimeMachinePhase(machine, today);
    if (phase === 'editable' || phase === 'opened') {
      await loadContent(machine);
    }
  }

  function backToList() {
    selectedId = null;
    syncMachineParam(null);
    clearContent();
  }

  async function loadContent(machine: TimeMachine) {
    if (!machine.id) return;
    contentLoading = true;
    const [questionsRes, mediaRes, linksRes] = await Promise.all([
      repo.timeMachines.questions.list(machine.id),
      repo.timeMachines.media.list(machine.id),
      repo.timeMachines.links.list(machine.id)
    ]);

    if (questionsRes.error) console.error('Error loading questions:', questionsRes.error);
    if (mediaRes.error) console.error('Error loading media:', mediaRes.error);
    if (linksRes.error) console.error('Error loading links:', linksRes.error);

    questions = questionsRes.data || [];
    media = mediaRes.data || [];
    links = linksRes.data || [];

    const questionIds = questions
      .map((question) => question.id)
      .filter((id): id is string => Boolean(id));
    const answersRes = await repo.timeMachines.answers.listByQuestions(questionIds);
    answers = answersRes.data || [];

    const drafts: Record<string, string> = {};
    for (const question of questions) {
      if (!question.id) continue;
      const own = answers.find((answer) => answer.question_id === question.id && answer.user_id === userId);
      drafts[question.id] = own?.answer ?? '';
    }
    answerDrafts = drafts;

    const urlEntries = await Promise.all(
      media.map(async (item) => {
        if (!item.id) return null;
        const url = await repo.storage.getTimeMachineSignedUrl(item.storage_path);
        return url ? ([item.id, url] as const) : null;
      })
    );
    mediaUrls = Object.fromEntries(
      urlEntries.filter((entry): entry is readonly [string, string] => entry !== null)
    );
    contentLoading = false;
  }

  async function refreshSelectedContent() {
    if (selectedMachine) await loadContent(selectedMachine);
  }

  function defaultDate(daysFromToday: number): string {
    const date = new Date();
    date.setDate(date.getDate() + daysFromToday);
    return todayISODate(date);
  }

  function openCreateForm() {
    editingMachine = null;
    machineName = '';
    machineDescription = '';
    machineStart = defaultDate(0);
    machineSeal = defaultDate(30);
    machineOpen = defaultDate(180);
    machineError = '';
    showMachineForm = true;
  }

  function openEditForm(machine: TimeMachine) {
    editingMachine = machine;
    machineName = machine.name;
    machineDescription = machine.description;
    machineStart = machine.start_date;
    machineSeal = machine.seal_date;
    machineOpen = machine.open_date;
    machineError = '';
    showMachineForm = true;
  }

  function closeMachineForm() {
    showMachineForm = false;
    editingMachine = null;
    machineError = '';
  }

  async function saveMachine() {
    machineError = '';
    const name = machineName.trim();
    const description = machineDescription.trim();
    if (!name) {
      machineError = 'El nombre es obligatorio.';
      return;
    }
    if (!editingMachine) {
      if (!machineStart || !machineSeal || !machineOpen) {
        machineError = 'Completa las tres fechas.';
        return;
      }
      if (!(machineStart < machineSeal && machineSeal < machineOpen)) {
        machineError = 'Las fechas deben cumplir: inicio < encapsulamiento < apertura.';
        return;
      }
      if (machineSeal <= today) {
        machineError = 'La fecha de encapsulamiento debe ser posterior a hoy.';
        return;
      }
      if (!partnerId) {
        machineError = 'Conecta con tu pareja antes de crear una máquina del tiempo.';
        return;
      }
    }

    savingMachine = true;
    try {
      if (editingMachine?.id) {
        const { error } = await repo.timeMachines.updateMeta(editingMachine.id, { name, description });
        if (error) throw error;
        await loadMachines();
        if (selectedId === editingMachine.id) await refreshSelectedContent();
      } else {
        const { data, error } = await repo.timeMachines.insert({
          partner_id: partnerId as string,
          name,
          description,
          start_date: machineStart,
          seal_date: machineSeal,
          open_date: machineOpen
        });
        if (error || !data) throw error || new Error('No se pudo crear la máquina del tiempo.');
        await loadMachines();
        const found = machines.find((machine) => machine.id === data.id) ?? data;
        closeMachineForm();
        await openMachine(found);
        return;
      }
      closeMachineForm();
    } catch (error) {
      console.error('Error saving time machine:', error);
      machineError = 'No se pudo guardar la máquina del tiempo.';
    } finally {
      savingMachine = false;
    }
  }

  async function deleteMachine(machine: TimeMachine) {
    if (!machine.id) return;
    if (!confirm('¿Eliminar esta máquina del tiempo? Se borrará todo su contenido.')) return;
    const { error } = await repo.timeMachines.remove(machine.id);
    if (error) {
      console.error('Error deleting time machine:', error);
      return;
    }
    if (selectedId === machine.id) backToList();
    await loadMachines();
  }

  function authorLabel(authorId?: string): string {
    return authorId === userId ? 'Tú' : partnerLabel;
  }

  function answersFor(questionId?: string): TimeMachineAnswer[] {
    if (!questionId) return [];
    return answers.filter((answer) => answer.question_id === questionId);
  }

  function ownAnswerFor(questionId?: string): TimeMachineAnswer | undefined {
    if (!questionId) return undefined;
    return answers.find((answer) => answer.question_id === questionId && answer.user_id === userId);
  }

  async function addQuestion() {
    if (!selectedMachine?.id) return;
    questionError = '';
    const question = newQuestion.trim();
    if (!question) {
      questionError = 'Escribe una pregunta.';
      return;
    }
    savingQuestion = true;
    try {
      const { data: created, error } = await repo.timeMachines.questions.insert(selectedMachine.id, question);
      if (error || !created?.id) throw error || new Error('No se pudo guardar la pregunta.');
      if (newAnswer.trim()) {
        const { error: answerError } = await repo.timeMachines.answers.upsert(created.id, newAnswer.trim());
        if (answerError) throw answerError;
      }
      showQuestionForm = false;
      newQuestion = '';
      newAnswer = '';
      await refreshSelectedContent();
    } catch (error) {
      console.error('Error adding question:', error);
      questionError = 'No se pudo guardar la pregunta.';
    } finally {
      savingQuestion = false;
    }
  }

  async function saveAnswer(questionId: string) {
    const draft = (answerDrafts[questionId] ?? '').trim();
    if (!draft) {
      contentError = 'Escribe una respuesta antes de guardar.';
      return;
    }
    contentError = '';
    savingAnswerId = questionId;
    try {
      const { error } = await repo.timeMachines.answers.upsert(questionId, draft);
      if (error) throw error;
      await refreshSelectedContent();
    } catch (error) {
      console.error('Error saving answer:', error);
      contentError = 'No se pudo guardar tu respuesta.';
    } finally {
      savingAnswerId = null;
    }
  }

  async function deleteQuestion(questionId: string) {
    if (!confirm('¿Eliminar esta pregunta y sus respuestas?')) return;
    const { error } = await repo.timeMachines.questions.remove(questionId);
    if (error) {
      console.error('Error deleting question:', error);
      return;
    }
    await refreshSelectedContent();
  }

  function formatSeconds(total: number): string {
    const seconds = Math.max(0, Math.round(total));
    if (seconds >= 60) return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    return `${seconds} s`;
  }

  function cancelUploadMedia() {
    if (!uploadController) return;
    uploadStatus = 'Cancelando...';
    uploadController.abort();
  }

  function onMediaFileChange(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    mediaFile = input.files?.[0] ?? null;
    contentError = '';
  }

  async function uploadMedia() {
    if (!selectedMachine?.id) return;
    contentError = '';
    if (!mediaFile) {
      contentError = 'Selecciona una foto o un video.';
      return;
    }

    const machine = selectedMachine;
    const file = mediaFile;
    const isVideo = file.type.startsWith('video/');
    const controller = new AbortController();
    uploadController = controller;
    uploadingMedia = true;
    uploadProgress = 0;
    uploadProcessedTime = 0;
    uploadDuration = 0;
    uploadCanCancel = isVideo;
    uploadStatus = isVideo ? 'Comprimiendo video...' : 'Comprimiendo foto...';

    try {
      const compressed = isVideo
        ? await compressVideoToWebm(
            file,
            (update) => {
              uploadProgress = Math.round(update.progress * 100);
              uploadProcessedTime = update.processedTime;
              uploadDuration = update.duration;
              uploadStatus = update.retrying
                ? `El archivo supera 12 MB; reintentando con menor resolución (${update.resolution})...`
                : 'Comprimiendo video...';
            },
            controller.signal
          )
        : await compressPhotoToWebp(file);
      uploadCanCancel = false;
      uploadProgress = 0;
      uploadProcessedTime = 0;
      uploadDuration = 0;
      uploadStatus = 'Subiendo archivo...';
      const path = `${machine.id}/${userId}/${crypto.randomUUID()}.${compressed.extension}`;
      const { error: uploadError } = await repo.storage.uploadTimeMachineMedia(
        path,
        compressed.blob,
        compressed.mimeType
      );
      if (uploadError) throw new MediaUserError('No se pudo subir el archivo a la máquina del tiempo.');

      const { error: insertError } = await repo.timeMachines.media.insert({
        machine_id: machine.id as string,
        kind: isVideo ? 'video' : 'photo',
        storage_path: path,
        mime_type: compressed.mimeType,
        caption: mediaCaption.trim()
      });
      if (insertError) {
        await repo.storage.deleteTimeMachineMedia(path);
        throw new MediaUserError('No se pudo registrar el archivo en la máquina del tiempo.');
      }

      mediaFile = null;
      mediaCaption = '';
      if (mediaInput) mediaInput.value = '';
      await refreshSelectedContent();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        uploadStatus = '';
      } else if (error instanceof MediaUserError) {
        contentError = error.message;
      } else {
        console.error('Error uploading media:', error);
        contentError = 'Oops, ocurrió un error inesperado. Contacte con su ingeniero de confianza';
      }
    } finally {
      uploadingMedia = false;
      uploadStatus = '';
      uploadProgress = 0;
      uploadProcessedTime = 0;
      uploadDuration = 0;
      uploadCanCancel = false;
      uploadController = null;
    }
  }

  async function deleteMedia(item: TimeMachineMedia) {
    if (!item.id) return;
    if (!confirm('¿Eliminar este archivo de la máquina del tiempo?')) return;
    const { error } = await repo.timeMachines.media.remove(item.id);
    if (error) {
      console.error('Error deleting media:', error);
      return;
    }
    await repo.storage.deleteTimeMachineMedia(item.storage_path);
    await refreshSelectedContent();
  }

  function openNewLinkForm() {
    editingLink = null;
    linkUrl = '';
    linkTitle = '';
    linkDescription = '';
    linkImage = '';
    linkError = '';
    showLinkForm = true;
  }

  function openEditLinkForm(link: TimeMachineLink) {
    editingLink = link;
    linkUrl = link.url;
    linkTitle = link.title;
    linkDescription = link.description;
    linkImage = link.og_image;
    linkError = '';
    showLinkForm = true;
  }

  function closeLinkForm() {
    if (linkFetchTimer) {
      clearTimeout(linkFetchTimer);
      linkFetchTimer = null;
    }
    showLinkForm = false;
    editingLink = null;
    linkError = '';
  }

  function isHttpUrl(value: string): boolean {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }

  function normalizeHttpUrl(value: string): string | null {
    const trimmed = value.trim();
    return isHttpUrl(trimmed) ? trimmed : null;
  }

  async function fetchLinkMetadata(url?: string) {
    const target = normalizeHttpUrl(url || linkUrl);
    if (!target) return;
    fetchingLink = true;
    try {
      const response = await fetch(`/api/og?url=${encodeURIComponent(target)}`);
      if (!response.ok) throw new Error('No se pudieron obtener los datos.');
      const metadata = await response.json();
      linkTitle = metadata.title || target;
      linkDescription = metadata.description || '';
      linkImage = metadata.image || '';
    } catch (error) {
      console.error('Error fetching link metadata:', error);
    } finally {
      fetchingLink = false;
    }
  }

  function onLinkUrlInput(value: string) {
    linkUrl = value;
    linkTitle = '';
    linkDescription = '';
    linkImage = '';
    if (linkFetchTimer) clearTimeout(linkFetchTimer);
    if (isHttpUrl(value.trim())) {
      linkFetchTimer = setTimeout(() => void fetchLinkMetadata(value), 800);
    }
  }

  async function saveLink() {
    if (!selectedMachine?.id) return;
    linkError = '';
    const url = normalizeHttpUrl(linkUrl);
    if (!url) {
      linkError = 'Introduce una URL válida que empiece por http:// o https://.';
      return;
    }
    savingLink = true;
    try {
      if (!linkTitle.trim() && !fetchingLink) await fetchLinkMetadata(url);
      const payload = {
        url,
        title: linkTitle.trim() || url,
        description: linkDescription.trim(),
        og_image: normalizeHttpUrl(linkImage) ?? ''
      };
      if (editingLink?.id) {
        const { error } = await repo.timeMachines.links.update(editingLink.id, payload);
        if (error) throw error;
      } else {
        const { error } = await repo.timeMachines.links.insert({
          machine_id: selectedMachine.id,
          ...payload
        });
        if (error) throw error;
      }
      closeLinkForm();
      await refreshSelectedContent();
    } catch (error) {
      console.error('Error saving link:', error);
      linkError = 'No se pudo guardar el enlace.';
    } finally {
      savingLink = false;
    }
  }

  async function deleteLink(linkId: string) {
    if (!confirm('¿Eliminar este enlace?')) return;
    const { error } = await repo.timeMachines.links.remove(linkId);
    if (error) {
      console.error('Error deleting link:', error);
      return;
    }
    await refreshSelectedContent();
  }

  function linkHostname(url: string): string {
    try {
      return new URL(url).hostname;
    } catch {
      return url;
    }
  }
</script>

<div class="time-machine fade-in">
  {#if loading}
    <div class="card empty-state">Cargando máquina del tiempo...</div>
  {:else if !partnerId}
    <div class="card tm-empty">
      <div class="tm-empty-icon">💞</div>
      <h2>Conecta con tu pareja</h2>
      <p>La Máquina del tiempo es un espacio compartido. Conecta con tu pareja en la pestaña Conexión para empezar.</p>
      <button class="btn btn-secondary" onclick={() => goto('/partner?tab=connection')}>Ir a Conexión</button>
    </div>
  {:else if selectedMachine}
    <div class="tm-detail">
      <div class="tm-detail-top">
        <button class="btn btn-ghost" onclick={backToList}>← Volver a las máquinas</button>
        {#if canManageMachine}
          <div class="tm-detail-actions">
            <button class="btn btn-secondary" onclick={() => {
              if (selectedMachine) openEditForm(selectedMachine);
            }}>Editar datos</button>
            <button class="btn btn-ghost tm-danger-btn" onclick={() => {
              if (selectedMachine) void deleteMachine(selectedMachine);
            }}>Eliminar</button>
          </div>
        {/if}
      </div>

      <div class="tm-detail-header">
        <div>
          <h2 class="section-title">{selectedMachine.name}</h2>
          {#if selectedMachine.description}
            <p class="tm-description">{selectedMachine.description}</p>
          {/if}
        </div>
        {#if selectedPhase}
          <span class="tm-phase tm-phase-{selectedPhase}">{TIME_MACHINE_PHASE_LABELS[selectedPhase]}</span>
        {/if}
      </div>

      {#if selectedAlert}
        <div class="tm-alert tm-alert-{selectedAlert.tier}" role="status">
          <strong>{selectedAlert.title}</strong>
          <span>{selectedAlert.message}</span>
        </div>
      {/if}

      <div class="card tm-meta">
        <div class="tm-meta-item">
          <span>Inicio editable</span>
          <strong>{formatTimeMachineDate(selectedMachine.start_date)}</strong>
        </div>
        <div class="tm-meta-item">
          <span>Encapsulamiento</span>
          <strong>{formatTimeMachineDate(selectedMachine.seal_date)}</strong>
        </div>
        <div class="tm-meta-item">
          <span>Apertura</span>
          <strong>{formatTimeMachineDate(selectedMachine.open_date)}</strong>
        </div>
        <div class="tm-countdown">
          <strong>{getOpeningCountdownLabel(selectedMachine.open_date, today)}</strong>
          <span>{getPhaseCountdownLabel(selectedMachine, today)}</span>
        </div>
      </div>

      {#if selectedPhase === 'upcoming'}
        <div class="card tm-vault">
          <div class="tm-vault-icon">⏳</div>
          <h3>Próximamente</h3>
          <p>Podrás empezar a llenarla el {formatTimeMachineDate(selectedMachine.start_date)}.</p>
          <p class="tm-muted">Apertura: {formatTimeMachineDate(selectedMachine.open_date)}</p>
        </div>
      {:else if selectedPhase === 'sealed'}
        <div class="card tm-vault">
          <div class="tm-vault-icon">🔒</div>
          <h3>Máquina encapsulada</h3>
          <p>Nadie puede ver ni editar el contenido hasta el {formatTimeMachineDate(selectedMachine.open_date)}.</p>
          <div class="tm-big-countdown">{daysUntilDate(selectedMachine.open_date, today)}</div>
          <span class="tm-muted">
            {daysUntilDate(selectedMachine.open_date, today) === 1 ? 'día para la apertura' : 'días para la apertura'}
          </span>
        </div>
      {:else}
        <div class="tm-privacy-note">
          {#if editable}
            🔐 Solo tú puedes ver lo que guardas aquí. Tu pareja no puede verlo hasta la apertura.
          {:else}
            ✨ La máquina está abierta. Este es todo el contenido que guardaron.
          {/if}
        </div>

        <div class="tm-content-tabs" role="tablist" aria-label="Contenido de la máquina del tiempo">
          <button class="tm-content-tab" class:active={contentTab === 'questions'} role="tab" aria-selected={contentTab === 'questions'} onclick={() => { contentTab = 'questions'; contentError = ''; }}>
            💭 Preguntas
          </button>
          <button class="tm-content-tab" class:active={contentTab === 'media'} role="tab" aria-selected={contentTab === 'media'} onclick={() => { contentTab = 'media'; contentError = ''; }}>
            📸 Fotos y videos
          </button>
          <button class="tm-content-tab" class:active={contentTab === 'links'} role="tab" aria-selected={contentTab === 'links'} onclick={() => { contentTab = 'links'; contentError = ''; }}>
            🔗 Enlaces
          </button>
        </div>

        {#if contentError}
          <div class="tm-error" role="alert">{contentError}</div>
        {/if}

        {#if contentLoading}
          <div class="card empty-state">Cargando contenido...</div>
        {:else if contentTab === 'questions'}
          <div class="tm-section">
            {#if editable}
              <div class="tm-section-head">
                <h3>Preguntas anónimas</h3>
                <button class="btn btn-primary" onclick={() => { questionError = ''; showQuestionForm = true; }}>+ Nueva pregunta</button>
              </div>
              <p class="tm-hint">Las preguntas son anónimas y las veis los dos. Cada uno responde por su cuenta y nadie ve la respuesta del otro hasta la apertura.</p>
              {#if showQuestionForm}
                <div class="card tm-inline-form">
                  <h3>Nueva pregunta anónima</h3>
                  <div class="form-group">
                    <label for="tm-new-question">Pregunta</label>
                    <textarea id="tm-new-question" rows="2" placeholder="¿Qué quieres preguntar?" bind:value={newQuestion}></textarea>
                  </div>
                  <div class="form-group">
                    <label for="tm-new-answer">Tu respuesta (opcional, solo tú la verás hasta la apertura)</label>
                    <textarea id="tm-new-answer" rows="3" placeholder="Escribe tu respuesta..." bind:value={newAnswer}></textarea>
                  </div>
                  {#if questionError}
                    <div class="tm-error" role="alert">{questionError}</div>
                  {/if}
                  <div class="form-actions">
                    <button class="btn btn-secondary" onclick={() => { showQuestionForm = false; newQuestion = ''; newAnswer = ''; questionError = ''; }}>Cancelar</button>
                    <button class="btn btn-primary" disabled={savingQuestion} onclick={addQuestion}>{savingQuestion ? 'Guardando...' : 'Guardar pregunta'}</button>
                  </div>
                </div>
              {/if}
            {:else}
              <div class="tm-section-head">
                <h3>Preguntas anónimas</h3>
              </div>
              <p class="tm-hint">Estas son todas las preguntas y las respuestas de ambos.</p>
            {/if}

            {#if questions.length === 0}
              <div class="card empty-state">Aún no hay preguntas. Añade la primera. 💭</div>
            {:else}
              <div class="tm-question-list">
                {#each questions as question (question.id)}
                  {@const questionAnswers = answersFor(question.id)}
                  {@const ownAnswer = ownAnswerFor(question.id)}
                  <article class="card tm-question">
                    <div class="tm-question-head">
                      <span class="tm-anon">Anónima</span>
                      {#if editable && question.id}
                        <button class="icon-action danger" onclick={() => deleteQuestion(question.id as string)} aria-label="Eliminar pregunta" title="Eliminar pregunta">✕</button>
                      {/if}
                    </div>
                    <p class="tm-question-text">{question.question}</p>
                    {#if editable}
                      <label class="tm-label" for={`answer-${question.id ?? ''}`}>Tu respuesta (solo tú puedes verla hasta la apertura)</label>
                      <textarea
                        id={`answer-${question.id ?? ''}`}
                        rows="3"
                        placeholder="Escribe tu respuesta..."
                        value={answerDrafts[question.id ?? ''] ?? ''}
                        oninput={(event) => {
                          if (question.id) answerDrafts[question.id] = (event.currentTarget as HTMLTextAreaElement).value;
                        }}
                      ></textarea>
                      <div class="tm-row-end">
                        <button
                          class="btn btn-primary"
                          disabled={savingAnswerId === question.id}
                          onclick={() => { if (question.id) void saveAnswer(question.id); }}
                        >
                          {savingAnswerId === question.id ? 'Guardando...' : ownAnswer ? 'Actualizar respuesta' : 'Guardar respuesta'}
                        </button>
                      </div>
                    {:else}
                      <div class="tm-answers">
                        {#if questionAnswers.length === 0}
                          <p class="tm-muted">Sin respuestas.</p>
                        {:else}
                          {#each questionAnswers as answer (answer.id)}
                            <div class="tm-answer">
                              <span class="tm-author">{authorLabel(answer.user_id)}</span>
                              <p>{answer.answer}</p>
                            </div>
                          {/each}
                        {/if}
                      </div>
                    {/if}
                  </article>
                {/each}
              </div>
            {/if}
          </div>
        {:else if contentTab === 'media'}
          <div class="tm-section">
            {#if editable}
              <div class="tm-section-head">
                <h3>Fotos y videos</h3>
              </div>
              <div class="card tm-inline-form">
                <div class="form-group">
                  <label for="tm-media-file">Archivo</label>
                  <input id="tm-media-file" type="file" accept="image/*,video/*" bind:this={mediaInput} onchange={onMediaFileChange} />
                </div>
                <p class="tm-hint">Las fotos se convierten a WebP (máximo 500 KB) y los videos a WebM (máximo 12 MB).</p>
                <div class="form-group">
                  <label for="tm-media-caption">Descripción (opcional)</label>
                  <input id="tm-media-caption" type="text" placeholder="Un pie de foto o video..." bind:value={mediaCaption} />
                </div>
                {#if uploadingMedia}
                  <div class="tm-upload-status" role="status" aria-live="polite">
                    <div class="tm-upload-head">
                      <span>{uploadStatus}</span>
                      {#if uploadProgress > 0}
                        <span class="tm-upload-meta">
                          {uploadProgress}%{#if uploadDuration > 0} · {formatSeconds(uploadProcessedTime)} / {formatSeconds(uploadDuration)}{/if}
                        </span>
                      {/if}
                    </div>
                    <div
                      class="tm-progress-track"
                      class:indeterminate={uploadProgress === 0}
                      role="progressbar"
                      aria-label="Progreso de subida"
                      aria-valuemin="0"
                      aria-valuemax="100"
                      aria-valuenow={uploadProgress}
                    >
                      <div class="tm-progress-fill" style:width={uploadProgress > 0 ? `${uploadProgress}%` : undefined}></div>
                    </div>
                  </div>
                {/if}
                <div class="form-actions">
                  <button class="btn btn-primary" disabled={uploadingMedia || !mediaFile} onclick={uploadMedia}>
                    {uploadingMedia ? 'Procesando...' : 'Subir archivo'}
                  </button>
                  {#if uploadingMedia && uploadCanCancel}
                    <button class="btn btn-secondary" onclick={cancelUploadMedia}>Cancelar</button>
                  {/if}
                </div>
              </div>
            {:else}
              <div class="tm-section-head">
                <h3>Fotos y videos</h3>
              </div>
            {/if}

            {#if media.length === 0}
              <div class="card empty-state">{editable ? 'Aún no has subido fotos ni videos.' : 'No hay fotos ni videos.'}</div>
            {:else}
              <div class="tm-media-grid">
                {#each media as item (item.id)}
                  <article class="card tm-media-card">
                    <div class="tm-media-preview">
                      {#if mediaUrls[item.id ?? ''] && isHttpUrl(mediaUrls[item.id ?? ''])}
                        {#if item.kind === 'photo'}
                          <img src={mediaUrls[item.id ?? '']} alt={item.caption || 'Foto de la máquina del tiempo'} loading="lazy" />
                        {:else}
                          <video src={mediaUrls[item.id ?? '']} controls playsinline preload="metadata">
                            <track kind="captions" />
                          </video>
                        {/if}
                      {:else}
                        <div class="empty-state">No se pudo cargar el archivo.</div>
                      {/if}
                    </div>
                    <div class="tm-media-body">
                      {#if opened}
                        <span class="tm-author">{authorLabel(item.user_id)}</span>
                      {/if}
                      {#if item.caption}
                        <p class="tm-media-caption">{item.caption}</p>
                      {/if}
                      {#if editable && item.id}
                        <div class="tm-row-end">
                          <button class="btn btn-ghost tm-small-danger" onclick={() => deleteMedia(item)}>Eliminar</button>
                        </div>
                      {/if}
                    </div>
                  </article>
                {/each}
              </div>
            {/if}
          </div>
        {:else}
          <div class="tm-section">
            <div class="tm-section-head">
              <h3>Enlaces</h3>
              {#if editable}
                <button class="btn btn-primary" onclick={openNewLinkForm}>+ Nuevo enlace</button>
              {/if}
            </div>

            {#if links.length === 0}
              <div class="card empty-state">{editable ? 'Aún no has guardado enlaces.' : 'No hay enlaces.'}</div>
            {:else}
              <div class="tm-links-grid">
                {#each links as link (link.id)}
                  <article class="card tm-link-card">
                    {#if isHttpUrl(link.og_image)}
                      <div class="tm-link-image">
                        <img src={link.og_image} alt={link.title || 'Vista previa del enlace'} loading="lazy" />
                      </div>
                    {/if}
                    <div class="tm-link-body">
                      {#if opened}
                        <span class="tm-author">{authorLabel(link.user_id)}</span>
                      {/if}
                      <h4>{link.title || link.url}</h4>
                      {#if link.description}
                        <p>{link.description}</p>
                      {/if}
                      {#if isHttpUrl(link.url)}
                        <a href={link.url} target="_blank" rel="noreferrer">{linkHostname(link.url)}</a>
                      {:else}
                        <span class="tm-invalid-link">{link.url}</span>
                      {/if}
                      {#if editable && link.id}
                        <div class="tm-row-end">
                          <button class="btn btn-ghost" onclick={() => openEditLinkForm(link)}>Editar</button>
                          <button class="btn btn-ghost tm-small-danger" onclick={() => deleteLink(link.id as string)}>Eliminar</button>
                        </div>
                      {/if}
                    </div>
                  </article>
                {/each}
              </div>
            {/if}
          </div>
        {/if}
      {/if}
    </div>
  {:else}
    <div class="section-header">
      <div>
        <h2 class="section-title">⏳ Máquina del tiempo</h2>
        <div class="section-subtitle">Cápsulas privadas para abrir juntos</div>
      </div>
      <button class="btn btn-primary" onclick={openCreateForm}>+ Nueva máquina</button>
    </div>

    {#if machines.length === 0}
      <div class="card tm-empty">
        <div class="tm-empty-icon">⏳</div>
        <h2>Todavía no hay máquinas del tiempo</h2>
        <p>Crea la primera para guardar fotos, videos, enlaces y preguntas que abriréis juntos más adelante.</p>
      </div>
    {:else}
      <div class="tm-grid">
        {#each machines as machine (machine.id)}
          {@const phase = getTimeMachinePhase(machine, today)}
          {@const alert = getTimeMachineAlert(machine, today)}
          <button class="card tm-card" onclick={() => openMachine(machine)}>
            <div class="tm-card-head">
              <h3>{machine.name}</h3>
              <span class="tm-phase tm-phase-{phase}">{TIME_MACHINE_PHASE_LABELS[phase]}</span>
            </div>
            {#if machine.description}
              <p class="tm-card-description">{machine.description}</p>
            {/if}
            {#if alert}
              <div class="tm-card-alert tm-alert-{alert.tier}">{alert.title}</div>
            {/if}
            <div class="tm-card-dates">
              <span>Inicio: {formatTimeMachineDate(machine.start_date)}</span>
              <span>Apertura: {formatTimeMachineDate(machine.open_date)}</span>
            </div>
            <div class="tm-card-countdown">
              <strong>{getOpeningCountdownLabel(machine.open_date, today)}</strong>
              <span>{getPhaseCountdownLabel(machine, today)}</span>
            </div>
          </button>
        {/each}
      </div>
    {/if}
  {/if}

  {#if showMachineForm}
    <div class="modal-backdrop" role="presentation" onpointerdown={(event) => {
      if (event.target === event.currentTarget) closeMachineForm();
    }}>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="tm-machine-form-title">
        <h3 id="tm-machine-form-title">{editingMachine ? 'Editar máquina del tiempo' : 'Nueva máquina del tiempo'}</h3>
        <div class="form-group">
          <label for="tm-machine-name">Nombre</label>
          <input id="tm-machine-name" type="text" maxlength="120" placeholder="Nuestra cápsula del tiempo" bind:value={machineName} />
        </div>
        <div class="form-group">
          <label for="tm-machine-description">Descripción u objetivo</label>
          <textarea id="tm-machine-description" rows="3" placeholder="¿Qué queréis guardar y por qué?" bind:value={machineDescription}></textarea>
        </div>
        {#if editingMachine}
          <div class="tm-readonly-dates">
            <span>Inicio editable: <strong>{formatTimeMachineDate(machineStart)}</strong></span>
            <span>Encapsulamiento: <strong>{formatTimeMachineDate(machineSeal)}</strong></span>
            <span>Apertura: <strong>{formatTimeMachineDate(machineOpen)}</strong></span>
            <p class="tm-hint">Las fechas no se pueden modificar una vez creada la máquina.</p>
          </div>
        {:else}
          <div class="form-group">
            <label for="tm-machine-start">Fecha de inicio (desde la que es editable)</label>
            <input id="tm-machine-start" type="date" bind:value={machineStart} />
          </div>
          <div class="form-group">
            <label for="tm-machine-seal">Fecha de encapsulamiento (no se puede ver ni editar)</label>
            <input id="tm-machine-seal" type="date" bind:value={machineSeal} />
          </div>
          <div class="form-group">
            <label for="tm-machine-open">Fecha de apertura</label>
            <input id="tm-machine-open" type="date" bind:value={machineOpen} />
          </div>
          <p class="tm-hint">Las fechas no se podrán modificar después de crear la máquina.</p>
        {/if}
        {#if machineError}
          <div class="tm-error" role="alert">{machineError}</div>
        {/if}
        <div class="form-actions">
          <button class="btn btn-secondary" onclick={closeMachineForm}>Cancelar</button>
          <button class="btn btn-primary" disabled={savingMachine} onclick={saveMachine}>
            {savingMachine ? 'Guardando...' : editingMachine ? 'Guardar cambios' : 'Crear máquina'}
          </button>
        </div>
      </div>
    </div>
  {/if}

  {#if showLinkForm}
    <div class="modal-backdrop" role="presentation" onpointerdown={(event) => {
      if (event.target === event.currentTarget) closeLinkForm();
    }}>
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="tm-link-form-title">
        <h3 id="tm-link-form-title">{editingLink ? 'Editar enlace' : 'Nuevo enlace'}</h3>
        <div class="form-group">
          <label for="tm-link-url">URL</label>
          <div class="tm-url-row">
            <input id="tm-link-url" type="url" placeholder="https://ejemplo.com" value={linkUrl} oninput={(event) => onLinkUrlInput((event.currentTarget as HTMLInputElement).value)} />
            <button class="btn btn-secondary" disabled={fetchingLink || !linkUrl.trim()} onclick={() => void fetchLinkMetadata()}>
              {fetchingLink ? 'Cargando...' : 'Obtener datos'}
            </button>
          </div>
        </div>
        <div class="form-group">
          <label for="tm-link-title">Título</label>
          <input id="tm-link-title" type="text" placeholder="Título del enlace" bind:value={linkTitle} />
        </div>
        <div class="form-group">
          <label for="tm-link-description">Descripción</label>
          <textarea id="tm-link-description" rows="3" placeholder="Descripción del enlace" bind:value={linkDescription}></textarea>
        </div>
        {#if isHttpUrl(linkImage)}
          <div class="form-group">
            <span class="tm-label">Vista previa</span>
            <div class="tm-link-preview">
              <img src={linkImage} alt="Vista previa del enlace" />
            </div>
          </div>
        {/if}
        {#if linkError}
          <div class="tm-error" role="alert">{linkError}</div>
        {/if}
        <div class="form-actions">
          <button class="btn btn-secondary" onclick={closeLinkForm}>Cancelar</button>
          <button class="btn btn-primary" disabled={savingLink || !linkUrl.trim()} onclick={saveLink}>
            {savingLink ? 'Guardando...' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  {/if}
</div>

<style>
  .time-machine { width: 100%; }

  .tm-empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 40px 24px;
    text-align: center;
    color: var(--text2);
  }

  .tm-empty h2 { color: var(--text); font-size: 18px; }
  .tm-empty p { max-width: 520px; font-size: 14px; }
  .tm-empty-icon { font-size: 38px; }

  .tm-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr));
    gap: 16px;
  }

  .tm-card {
    display: flex;
    flex-direction: column;
    gap: 10px;
    text-align: left;
    cursor: pointer;
    transition: transform var(--transition), border-color var(--transition);
  }

  .tm-card:hover {
    transform: translateY(-2px);
    border-color: var(--accent);
  }

  .tm-card-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
  }

  .tm-card-head h3 { margin: 0; font-size: 16px; }
  .tm-card-description { color: var(--text2); font-size: 13px; white-space: pre-line; }

  .tm-card-dates {
    display: flex;
    flex-direction: column;
    gap: 2px;
    color: var(--text3);
    font-size: 11px;
    font-family: var(--font-mono);
  }

  .tm-card-countdown {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-top: auto;
    padding-top: 10px;
    border-top: 1px solid var(--border);
  }

  .tm-card-countdown strong { color: var(--text); font-size: 14px; }
  .tm-card-countdown span { color: var(--text2); font-size: 12px; }

  .tm-phase {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 700;
    font-family: var(--font-mono);
    border: 1px solid var(--border);
  }

  .tm-phase-upcoming { color: var(--accent-blue); border-color: var(--accent-blue); }
  .tm-phase-editable { color: var(--accent-green); border-color: var(--accent-green); }
  .tm-phase-sealed { color: var(--accent-orange); border-color: var(--accent-orange); }
  .tm-phase-opened { color: var(--accent-purple); border-color: var(--accent-purple); }

  .tm-detail { display: flex; flex-direction: column; gap: 18px; }

  .tm-detail-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }

  .tm-detail-actions { display: flex; gap: 8px; flex-wrap: wrap; }

  .tm-detail-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 14px;
    flex-wrap: wrap;
  }

  .tm-description {
    color: var(--text2);
    font-size: 14px;
    margin-top: 6px;
    white-space: pre-line;
  }

  .tm-meta {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
    gap: 14px;
    align-items: center;
    padding: 16px 18px;
  }

  .tm-meta-item { display: flex; flex-direction: column; gap: 3px; }
  .tm-meta-item span { color: var(--text3); font-size: 11px; font-family: var(--font-mono); text-transform: uppercase; letter-spacing: 0.05em; }
  .tm-meta-item strong { color: var(--text); font-size: 13px; }

  .tm-countdown {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding-left: 14px;
    border-left: 1px solid var(--border);
  }

  .tm-countdown strong { color: var(--accent); font-size: 15px; }
  .tm-countdown span { color: var(--text2); font-size: 12px; }

  .tm-alert {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 12px 16px;
    border-radius: var(--radius);
    border: 1px solid var(--border);
    background: var(--bg2);
    font-size: 13px;
  }

  .tm-alert strong { font-size: 14px; }
  .tm-alert-month, .tm-alert-week { border-color: var(--accent-yellow); color: var(--accent-yellow); }
  .tm-alert-day, .tm-alert-opened { border-color: var(--accent-orange); color: var(--accent-orange); }
  .tm-alert-month span, .tm-alert-week span, .tm-alert-day span, .tm-alert-opened span { color: var(--text2); }

  .tm-card-alert {
    padding: 6px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border);
    background: var(--bg2);
    font-size: 12px;
    font-weight: 600;
  }

  .tm-card-alert.tm-alert-month { color: var(--accent-yellow); border-color: var(--accent-yellow); }
  .tm-card-alert.tm-alert-week { color: var(--accent-yellow); border-color: var(--accent-yellow); }
  .tm-card-alert.tm-alert-day { color: var(--accent-orange); border-color: var(--accent-orange); }
  .tm-card-alert.tm-alert-opened { color: var(--accent-purple); border-color: var(--accent-purple); }

  .tm-vault {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 36px 24px;
    text-align: center;
    color: var(--text2);
  }

  .tm-vault h3 { color: var(--text); font-size: 18px; margin: 0; }
  .tm-vault p { max-width: 560px; font-size: 14px; }
  .tm-vault-icon { font-size: 42px; }
  .tm-big-countdown { font-size: 44px; font-weight: 800; color: var(--accent-orange); font-family: var(--font-display); line-height: 1; }

  .tm-privacy-note {
    padding: 11px 14px;
    border-radius: var(--radius);
    border: 1px solid var(--border);
    background: var(--bg2);
    color: var(--text2);
    font-size: 13px;
  }

  .tm-content-tabs {
    display: flex;
    gap: 4px;
    flex-wrap: wrap;
    background: var(--bg2);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    padding: 6px;
  }

  .tm-content-tab {
    padding: 8px 14px;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--text3);
    background: transparent;
    border: none;
    transition: all var(--transition);
  }

  .tm-content-tab.active { background: var(--surface2); color: var(--text); }
  .tm-content-tab:hover:not(.active) { background: var(--surface); color: var(--text2); }

  .tm-section { display: flex; flex-direction: column; gap: 14px; }
  .tm-section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .tm-section-head h3 { margin: 0; }

  .tm-hint { color: var(--text3); font-size: 12px; }
  .tm-muted { color: var(--text2); font-size: 13px; }
  .tm-label { display: block; font-size: 12px; font-weight: 600; color: var(--text2); margin: 10px 0 6px; }
  .tm-row-end { display: flex; justify-content: flex-end; gap: 8px; margin-top: 10px; }

  .tm-error {
    padding: 10px 14px;
    border-radius: var(--radius);
    border: 1px solid var(--accent-red);
    color: var(--accent-red);
    background: var(--bg2);
    font-size: 13px;
  }

  .tm-inline-form { padding: 18px; }
  .tm-inline-form h3 { margin-bottom: 12px; }
  .tm-inline-form .form-actions { margin-top: 14px; }

  .tm-upload-status { display: flex; flex-direction: column; gap: 6px; }
  .tm-upload-head { display: flex; justify-content: space-between; gap: 12px; font-size: 12px; color: var(--text2); }
  .tm-upload-meta { color: var(--text3); font-family: var(--font-mono); white-space: nowrap; }
  .tm-progress-track { position: relative; height: 8px; border-radius: 999px; background: var(--bg3); border: 1px solid var(--border); overflow: hidden; }
  .tm-progress-fill { height: 100%; border-radius: 999px; background: var(--accent); transition: width 0.2s ease; }
  .tm-progress-track.indeterminate .tm-progress-fill { width: 35%; animation: tm-indeterminate 1.2s ease-in-out infinite; }
  @keyframes tm-indeterminate {
    0% { transform: translateX(-120%); }
    100% { transform: translateX(320%); }
  }

  .tm-question-list { display: flex; flex-direction: column; gap: 12px; }
  .tm-question { padding: 16px 18px; }

  .tm-question-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }

  .tm-anon {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: 999px;
    border: 1px solid var(--border);
    color: var(--text3);
    font-size: 10px;
    font-family: var(--font-mono);
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  .tm-question-text { font-size: 15px; font-weight: 600; color: var(--text); margin-top: 8px; white-space: pre-line; }

  .tm-answers { display: flex; flex-direction: column; gap: 10px; margin-top: 12px; }

  .tm-answer {
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border);
    background: var(--bg2);
  }

  .tm-answer p { margin-top: 4px; font-size: 14px; color: var(--text); white-space: pre-line; }
  .tm-author { color: var(--accent); font-size: 11px; font-weight: 700; font-family: var(--font-mono); text-transform: uppercase; letter-spacing: 0.05em; }

  .tm-media-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(240px, 100%), 1fr));
    gap: 16px;
  }

  .tm-media-card { padding: 0; overflow: hidden; display: flex; flex-direction: column; }

  .tm-media-preview {
    width: 100%;
    aspect-ratio: 4 / 3;
    background: var(--bg3);
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }

  .tm-media-preview img, .tm-media-preview video { width: 100%; height: 100%; object-fit: cover; display: block; }

  .tm-media-body { padding: 12px; display: flex; flex-direction: column; gap: 6px; }
  .tm-media-caption { font-size: 13px; color: var(--text2); white-space: pre-line; }

  .tm-links-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(240px, 100%), 1fr));
    gap: 16px;
  }

  .tm-link-card { padding: 0; overflow: hidden; display: flex; flex-direction: column; }

  .tm-link-image { width: 100%; height: 140px; overflow: hidden; background: var(--bg3); }
  .tm-link-image img { width: 100%; height: 100%; object-fit: cover; display: block; }

  .tm-link-body { padding: 12px; display: flex; flex-direction: column; gap: 6px; flex: 1; }
  .tm-link-body h4 { font-size: 14px; color: var(--text); line-height: 1.35; }
  .tm-link-body p { font-size: 12px; color: var(--text2); }
  .tm-link-body a { font-size: 11px; color: var(--accent-blue); word-break: break-all; }
  .tm-link-body a:hover { text-decoration: underline; }
  .tm-invalid-link { font-size: 11px; color: var(--accent-red); word-break: break-all; }

  .tm-link-preview { width: 100%; height: 150px; overflow: hidden; border-radius: var(--radius-sm); background: var(--bg3); }
  .tm-link-preview img { width: 100%; height: 100%; object-fit: cover; display: block; }

  .tm-url-row { display: flex; gap: 8px; }
  .tm-url-row input { flex: 1; }

  .tm-readonly-dates {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px 14px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    background: var(--bg3);
    font-size: 13px;
    color: var(--text2);
    margin-bottom: 12px;
  }

  .tm-readonly-dates strong { color: var(--text); }

  .tm-small-danger { color: var(--accent-red); font-size: 12px; padding: 4px 8px; }
  .tm-danger-btn { color: var(--accent-red); }

  @media (max-width: 900px) {
    .tm-meta { grid-template-columns: repeat(3, minmax(0, 1fr)); }
    .tm-countdown { grid-column: 1 / -1; padding-left: 0; padding-top: 10px; border-left: none; border-top: 1px solid var(--border); }
  }

  @media (max-width: 640px) {
    .tm-meta { grid-template-columns: 1fr; }
    .tm-url-row { flex-direction: column; }
  }
</style>
