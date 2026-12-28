<script lang="ts">
	import { onMount } from 'svelte';
	import Mic from '@lucide/svelte/icons/mic';
	import Square from '@lucide/svelte/icons/square';
	import X from '@lucide/svelte/icons/x';

	let { token, insert }: { token: string; insert: (text: string) => void } = $props();
	let mode = $state('');
	let phase = $state('idle');
	let message = $state('');
	let active: AbortController | undefined;
	let recorder: MediaRecorder | undefined;
	let stream: MediaStream | undefined;
	let timer: ReturnType<typeof setTimeout>;

	async function request(signal: AbortSignal, body?: ArrayBuffer) {
		const response = await fetch(body ? '/speech/listen' : '/speech/status', {
			method: 'POST', redirect: 'error', credentials: 'omit', signal,
			headers: { Authorization: `Bearer ${token}`, 'Content-Type': body ? 'application/octet-stream' : 'application/json' },
			body: body ?? '{}'
		});
		if (!response.ok) throw Error();
		return response.json();
	}
	onMount(() => {
		const status = new AbortController();
		if (window.isSecureContext && navigator.mediaDevices && window.MediaRecorder && window.OfflineAudioContext) {
			request(status.signal).then(result => { mode = result.mode; }).catch(() => {});
		}
		return () => { status.abort(); cancel(); };
	});
	function release() {
		clearTimeout(timer);
		stream?.getTracks().forEach(track => track.stop());
		stream = undefined;
		recorder = undefined;
	}
	function cancel(error = '') {
		active?.abort();
		active = undefined;
		release();
		phase = error ? 'error' : 'idle';
		message = error;
	}
	function finish() {
		phase = 'working';
		if (recorder?.state === 'recording') recorder.stop();
		release();
	}
	async function transcribe(blob: Blob, signal: AbortSignal) {
		try {
			const audio = new OfflineAudioContext(1, 1, 16000);
			const buffer = await audio.decodeAudioData(await blob.arrayBuffer());
			const samples = buffer.getChannelData(0).subarray(0, 160000);
			const pcm = new DataView(new ArrayBuffer(samples.length * 2));
			samples.forEach((v, i) => pcm.setInt16(2 * i, Math.max(-32768, Math.min(32767, v * 32768)), true));
			if (signal.aborted) return;
			const { text } = await request(signal, pcm.buffer);
			if (signal.aborted) return;
			if (text) insert(text);
			cancel(text ? '' : 'No speech detected.');
		} catch {
			if (!signal.aborted) cancel('Could not transcribe. Try again.');
		}
	}
	async function record() {
		active = new AbortController();
		const { signal } = active;
		phase = 'permission';
		try {
			const source = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
			if (signal.aborted) return source.getTracks().forEach(track => track.stop());
			stream = source;
			recorder = new MediaRecorder(source);
			const chunks: Blob[] = [];
			recorder.ondataavailable = e => { if (!signal.aborted) chunks.push(e.data); };
			recorder.onerror = () => { if (!signal.aborted) cancel('Recording failed.'); };
			recorder.onstop = () => {
				if (signal.aborted) return;
				if (phase !== 'working') return cancel('Recording interrupted.');
				void transcribe(new Blob(chunks), signal);
			};
			recorder.start();
			phase = 'recording';
			timer = setTimeout(finish, 10000);
		} catch {
			if (!signal.aborted) cancel('Microphone unavailable. Check permissions.');
		}
	}
</script>

<svelte:window onpagehide={() => cancel()} />
<svelte:document onvisibilitychange={() => { if (document.hidden) cancel(); }} />
{#if mode === 'local' || mode === 'remote'}
	<span class="dictate">
		<button type="button" class="ap-iconbtn" aria-label="Dictate message" title="Dictate message" aria-expanded={phase !== 'idle'} onclick={() => phase === 'idle' ? phase = 'confirm' : cancel()}>
			<Mic size={18} aria-hidden="true" />
		</button>
		{#if phase !== 'idle'}
			<span class="controls">
				<span role="status">{phase === 'confirm' ? `Record up to 10 seconds for ${mode === 'local' ? 'this Space’s local' : 'an authorized remote'} speech service. Adds text to your draft.` : phase === 'permission' ? 'Allow microphone access…' : phase === 'recording' ? 'Recording…' : phase === 'working' ? 'Transcribing…' : message}</span>
				{#if phase === 'confirm'}<button type="button" onclick={record}>Record</button>
				{:else if phase === 'recording'}<button type="button" class="ap-iconbtn" aria-label="Stop and transcribe" title="Stop and transcribe" onclick={finish}><Square size={16} fill="currentColor" /></button>{/if}
				<button type="button" class="ap-iconbtn" aria-label="Cancel dictation" title="Cancel" onclick={() => cancel()}><X size={18} /></button>
			</span>
		{/if}
	</span>
{/if}
<style>
	.dictate { position: relative; }
	.controls { display:flex; align-items:center; gap:.6rem; position:absolute; bottom:calc(100% + .6rem); right:-3rem; z-index:4; width:min(21rem, 80vw); background:Canvas; color:CanvasText; border:1px solid; border-radius:1rem; padding:.75rem; font-size:.875rem; line-height:1.4; white-space:normal; }
	.controls button { cursor:pointer; color:inherit; }
</style>
