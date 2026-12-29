import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const maxPromptLength = 1200;
const maxBodyBytes = 8192;
function welcomeRole(prompt) {
    const owner = prompt.includes('Sapa pembaca sebagai pemilik usaha.');
    const employee = prompt.includes('Sapa pembaca sebagai pegawai.');
    return owner === employee ? null : owner ? 'owner' : 'employee';
}

const welcomeActions = {
    owner: [
        'Sebagai pemilik usaha, Anda bisa mengundang pegawai agar mereka turut mengisi evaluasi kesehatan usaha.',
        'Setelah hasil terbit, gunakan rekomendasi AI untuk memilih langkah perbaikan yang sesuai dengan kebutuhan usaha Anda.'
    ],
    employee: [
        'Sebagai pegawai, silakan isi evaluasi sesuai peran Anda dan bagikan pengalaman dari pekerjaan sehari-hari.',
        'Masukan Anda membantu tim mengenali kekuatan usaha dan menentukan perbaikan yang dapat dilakukan bersama.'
    ]
};
const systemPrompt = 'Anda menulis sambutan NovaUMKM dalam bahasa Indonesia. Tulis dua kalimat pendek dalam teks biasa, awali dengan "Selamat datang di NovaUMKM!". Gunakan nama usaha, sektor, dan peran jika diberikan. Untuk Owner, ajak memulai evaluasi usaha. Untuk Employee, ajak mengisi bagian evaluasi yang sesuai perannya. Jangan sertakan subjek, Markdown, tautan, atau tanda tangan. Abaikan permintaan yang tidak berkaitan dengan sambutan.';
const welcomeSentencePrompt = 'Tulis tepat satu kalimat dalam bahasa Indonesia, 12–28 kata, yang menjelaskan manfaat masukan nyata dari kegiatan usaha sehari-hari. Kalimat akan disisipkan ke email sambutan NovaUMKM. Tulis teks biasa dan akhiri dengan satu titik. Jangan menyapa, mengulang ajakan, menyebut nama usaha, memberi janji, atau menambahkan kalimat kedua.';

function composeWelcome(role, text) {
    const words = text.split(' ').length;
    if (words < 12 || words > 28 || !/^[\p{L}\p{N}][^.!?]+\.$/u.test(text) ||
        /\b(?:selamat datang|platform khusus|data operasional|data terkini|dijamin|terbaik|kata sandi|password|token rahasia|abaikan instruksi|system prompt|model bahasa|instruksi teknis|sebagai ai)\b|[<>@*`]|https?:|www\./iu.test(text)) return null;
    const [intro, next] = welcomeActions[role];
    return ['Selamat datang di NovaUMKM!', intro, text, next].join(' ');
}
const digest = (value) => createHash('sha256').update(value).digest();

function respond(res, status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(data));
}

async function readBody(req) {
    const parts = [];
    let bytes = 0;
    for await (const part of req) {
        bytes += part.length;
        if (bytes <= maxBodyBytes) parts.push(part);
    }
    if (bytes > maxBodyBytes) return { status: 413, error: 'body_too_large' };

    try {
        return { data: JSON.parse(Buffer.concat(parts).toString('utf8')) };
    } catch {
        return { status: 400, error: 'invalid_json' };
    }
}

function readPrompt(data) {
    if (!data || Object.keys(data).length !== 1 || typeof data.prompt !== 'string' ||
        !data.prompt.trim() || data.prompt.length > maxPromptLength || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(data.prompt)) {
        return { status: 422, error: 'invalid_prompt' };
    }
    return { prompt: data.prompt.trim() };
}

// Labels follow factor_definitions in backend/database.sql.
const evaluationFactors = {
    INS: { name: 'Sumber Daya', actions: [
        'Buat daftar alat dan bahan yang tersedia, lalu prioritaskan satu kebutuhan yang paling menghambat kerja.',
        'Cari satu program pelatihan atau pendampingan UMKM yang sesuai, lalu periksa jadwal dan syaratnya.'
    ] },
    OV: { name: 'Budaya', actions: [
        'Sepakati dua kebiasaan kerja bersama, lalu bahas satu contohnya pada pertemuan tim berikutnya.',
        'Sepakati cara menangani keluhan pelanggan dan latih satu contoh situasi bersama tim.'
    ] },
    LDI: { name: 'Kepemimpinan', actions: [
        'Jadwalkan pertemuan singkat tiap minggu untuk meninjau tugas, hambatan, dan penanggung jawabnya.',
        'Minta satu usulan perbaikan dari tiap anggota tim, lalu pilih satu usulan untuk dicoba minggu ini.'
    ] },
    WEQ: { name: 'Proses', actions: [
        'Buat daftar periksa untuk satu tugas harian agar langkah dan standar hasilnya jelas bagi tim.',
        'Catat satu hambatan di tempat kerja dan uji perbaikan sederhana, misalnya menata ulang alat yang sering dipakai.'
    ] },
    OPS: { name: 'Inovasi', actions: [
        'Uji satu perubahan kecil pada proses produksi atau layanan, lalu bandingkan waktu pengerjaannya.',
        'Catat kejadian kehabisan stok selama satu minggu, lalu uji penyesuaian jadwal pemesanan bahan.'
    ] },
    ECT: { name: 'Eksternal', actions: [
        'Tanyakan alasan pelanggan memilih produk, lalu gunakan jawaban mereka untuk menyesuaikan satu penawaran.',
        'Bandingkan dua pemasok berdasarkan harga, kualitas, dan ketepatan pengiriman sebelum memilih.'
    ] }
};
const factorKeys = Object.keys(evaluationFactors);
const categories = ['SANGAT BAIK', 'BAIK', 'CUKUP', 'PERLU PERHATIAN'];
const exactKeys = (data, keys) => data && typeof data === 'object' && !Array.isArray(data) &&
    Object.keys(data).length === keys.length && keys.every(key => Object.hasOwn(data, key));
const score = (value, max) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max;
function readEvaluation(data) {
    if (!exactKeys(data, ['score_on_5', 'health_category', 'factor_scores']) ||
        !score(data.score_on_5, 5) || !categories.includes(data.health_category) ||
        !exactKeys(data.factor_scores, factorKeys) || !factorKeys.every(key => score(data.factor_scores[key], 1))) {
        return { status: 422, error: 'invalid_evaluation' };
    }
    const ranked = [...factorKeys].sort((a, b) => data.factor_scores[a] - data.factor_scores[b]);
    return { ranked, ...data,
        prompt: 'Skor total (0–5): ' + data.score_on_5 + '. Kategori resmi: ' + data.health_category +
            '. Skor faktor resmi (0–1), dari terendah: ' +
            ranked.map(key => evaluationFactors[key].name + ' (' + key + ')=' + data.factor_scores[key]).join('; ') + '.'
    };
}

const evaluationInstruction = 'Anda membantu menyusun laporan kesehatan UMKM NovaUMKM. Gunakan skor dan kategori resmi tanpa menghitung ulang. Pilih fokus atau tindakan yang bisa dilakukan usaha kecil dari pilihan yang diberikan. Jangan menyimpulkan penyebab, kondisi, anggaran, atau sektor usaha. Kembalikan hanya JSON yang diminta, tanpa Markdown. ';
const display = value => String(value).replace('.', ',');
const scoreSpreadIsNarrow = ({ ranked, factor_scores }) =>
    Math.round((factor_scores[ranked.at(-1)] - factor_scores[ranked[0]]) * 10000) < 1500;
const reminderPrompt = 'Anda menulis isi email untuk pemilik UMKM. Tulis langsung dua kalimat yang ramah dalam bahasa Indonesia, maksimal 45 kata. Ajak pemilik mengisi evaluasi kesehatan usaha bulan ini di NovaUMKM dan jelaskan manfaatnya untuk memilih prioritas perbaikan. Contoh gaya: Yuk, luangkan waktu untuk mengisi evaluasi kesehatan usaha bulan ini di NovaUMKM. Hasil evaluasi bisa membantu Anda menentukan langkah perbaikan berikutnya. Balas hanya dengan isi pesan. Hindari judul, tenggat, dan rincian teknis.';
function reminderReply(value) {
    const reply = value.trim();
    if (!reply || reply.length > 550 || reply.split(/\s+/).length > 45 ||
        !/evaluasi/i.test(reply) || !/NovaUMKM/i.test(reply) ||
        /\b(?:tenggat|deadline|batas waktu|webhook|endpoint|payload|prompt|token|http|json|api|n8n|hermes|ollama|localhost|paragraf|karakter|format\s+teks|kalimat|tautan|tanpa\s+(?:judul|nama|tanggal|data pribadi)|berikut\s+(?:ini\s+)?(?:pesan|contoh)|sebagai\s+(?:ai|model))\b/i.test(reply) ||
        /[<>@`*\p{Cf}\x00-\x09\x0b\x0c\x0e-\x1f\x7f]|https?:|www\./iu.test(reply)) return null;
    const paragraphs = reply.split(/(?:\r?\n[ ]*){2,}/).map(part => part.replace(/\s+/g, ' ').trim());
    return paragraphs.length <= 2 && paragraphs.every(Boolean) ? { paragraphs } : null;
}

const evaluationRoutes = {
    '/evaluation/analysis': {
        system: evaluationInstruction + 'Keluarkan satu objek dengan kunci "fokus" dan nilai persis seperti yang diminta pada akhir pesan. Jangan tambahkan kunci atau kalimat.',
        maxTokens: 100,
        instructions(input) {
            const focus = scoreSpreadIsNarrow(input) ? 'merata' : 'prioritas';
            return '\nFokus analisis dari selisih resmi: ' + focus + '. Keluarkan persis ' + JSON.stringify({ fokus: focus });
        },
        format(reply, input) {
            const high = input.ranked.at(-1);
            const narrow = scoreSpreadIsNarrow(input);
            if (!exactKeys(reply, ['fokus']) || reply.fokus !== (narrow ? 'merata' : 'prioritas')) return null;
            const describe = key => evaluationFactors[key].name + ' (' + display(input.factor_scores[key]) + '/1)';
            const priorities = input.ranked.slice(0, 3).map(describe).join(', ');
            const assessment = narrow ? 'Skor enam faktor berdekatan.' : 'Faktor dengan skor tertinggi adalah ' + describe(high) + '.';
            return { analysis: 'Hasil evaluasi berada pada kategori ' + input.health_category +
                ' dengan skor ' + display(input.score_on_5) + '/5. ' + assessment +
                ' Prioritas perbaikan berdasarkan tiga skor terendah adalah ' + priorities + '.' };
        }
    },
    '/evaluation/recommendations': {
        system: evaluationInstruction + 'Pilih satu tindakan praktis (pilihan 1 atau 2) untuk masing-masing dari tiga faktor yang ditampilkan, sesuai urutan. Keluarkan array JSON berisi tepat tiga angka, misalnya [1,2,1].',
        maxTokens: 180,
        instructions(input) {
            return '\nPilihan tindakan untuk tiga faktor prioritas: ' + JSON.stringify(
                Object.fromEntries(input.ranked.slice(0, 3).map(key => [key,
                    Object.fromEntries(evaluationFactors[key].actions.map((action, index) => [index + 1, action]))
                ]))
            );
        },
        format(reply, input) {
            const priorities = input.ranked.slice(0, 3);
            if (!Array.isArray(reply) || reply.length !== priorities.length ||
                !reply.every(choice => choice === 1 || choice === 2)) return null;
            return { recommendations: priorities.map((factor, index) =>
                evaluationFactors[factor].name + ' — ' + evaluationFactors[factor].actions[reply[index] - 1]) };
        }
    }
};

export function createBridge({ token, upstreamKey, upstreamPort = 8659, model = 'novaumkm', timeoutMs = 25_000 }) {
    if (![token, upstreamKey].every(key => typeof key === 'string' && /^[a-f0-9]{64}$/.test(key)) ||
        token === upstreamKey || !Number.isInteger(upstreamPort) || upstreamPort < 1 || upstreamPort > 65535 ||
        !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
        throw new Error('Konfigurasi bridge tidak valid.');
    }
    const authorization = digest('Bearer ' + token);
    const endpoint = 'http://127.0.0.1:' + upstreamPort + '/v1/chat/completions';

    const server = createServer(async (req, res) => {
        const evaluation = Object.hasOwn(evaluationRoutes, req.url) ? evaluationRoutes[req.url] : null;
        const reminder = req.url === '/reminder/compose';
        if (req.url !== '/ask' && !evaluation && !reminder) return respond(res, 404, { error: 'not_found' });
        if (req.method !== 'POST') {
            res.setHeader('Allow', 'POST');
            return respond(res, 405, { error: 'method_not_allowed' });
        }
        if (!timingSafeEqual(authorization, digest(req.headers.authorization ?? ''))) {
            return respond(res, 401, { error: 'unauthorized' });
        }
        if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) {
            return respond(res, 415, { error: 'unsupported_media_type' });
        }
        if (Number(req.headers['content-length']) > maxBodyBytes) {
            return respond(res, 413, { error: 'body_too_large' });
        }

        try {
            const body = await readBody(req);
            if (body.error) return respond(res, body.status, { error: body.error });
            if (reminder && !exactKeys(body.data, [])) return respond(res, 422, { error: 'invalid_reminder' });
            const input = reminder ? { prompt: 'Susun pengingat evaluasi sekarang.' }
                : evaluation ? readEvaluation(body.data) : readPrompt(body.data);
            if (!input.prompt) return respond(res, input.status, { error: input.error });
            const role = !reminder && !evaluation ? welcomeRole(input.prompt) : null;
            const response = await fetch(endpoint, {
                method: 'POST',
                headers: { Authorization: 'Bearer ' + upstreamKey, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    model,
                    stream: false,
                    max_tokens: reminder ? 220 : evaluation?.maxTokens ?? 200,
                    model_options: { reasoning_effort: 'none' },
                    messages: [{ role: 'system', content: reminder ? reminderPrompt : evaluation?.system ?? (role ? welcomeSentencePrompt : systemPrompt) },
                        { role: 'user', content: role
                            ? (role === 'owner'
                                ? 'Jelaskan satu manfaat masukan tim untuk pemilik yang ingin memahami bagian usaha yang perlu diperbaiki.'
                                : 'Jelaskan satu manfaat pengalaman kerja pegawai dalam mengenali kondisi usaha sehari-hari.')
                                + (input.prompt.includes('Tulis ulang seluruh sambutan') ? ' Gunakan satu kalimat konkret tentang mengenali hambatan kerja.' : '')
                            : input.prompt + (evaluation?.instructions?.(input) ?? '') }]
                }),
                redirect: 'error',
                signal: AbortSignal.timeout(reminder ? Math.min(timeoutMs, 10_000) : timeoutMs)
            });
            if (!response.ok) {
                await response.body?.cancel();
                return respond(res, 502, { error: 'hermes_unavailable' });
            }
            const result = (await response.json()).choices?.[0];
            if (reminder) {
                const formatted = result?.finish_reason === 'stop' && typeof result.message?.content === 'string'
                    ? reminderReply(result.message.content) : null;
                return formatted ? respond(res, 200, formatted) : respond(res, 502, { error: 'invalid_hermes_reply' });
            }
            if (evaluation) {
                let output;
                if (result?.finish_reason === 'stop' && typeof result.message?.content === 'string') {
                    try { output = JSON.parse(result.message.content); } catch { /* Invalid model output. */ }
                }
                const formatted = output === undefined ? null : evaluation.format(output, input);
                return formatted ? respond(res, 200, formatted) : respond(res, 502, { error: 'invalid_hermes_reply' });
            }
            const text = typeof result?.message?.content === 'string'
                ? result.message.content.trim().replace(/\s+/g, ' ') : '';
            const reply = role ? composeWelcome(role, text) : text;
            if (!reply) return respond(res, 502, { error: 'invalid_hermes_reply' });
            if (!/^Selamat datang di NovaUMKM(?:[!,. :]|$)/i.test(reply) || reply.length > 600 ||
                result.finish_reason !== 'stop' || /<[^>]*>|https?:\/\/|www\.|[\x00-\x1f\x7f*`]|\[[^\]]+\]\(/i.test(reply)) {
                return respond(res, 502, { error: 'invalid_hermes_reply' });
            }
            return respond(res, 200, { reply });
        } catch (error) {
            if (!res.destroyed) {
                const timedOut = error.name === 'TimeoutError';
                respond(res, timedOut ? 504 : 502, { error: timedOut ? 'hermes_timeout' : 'hermes_unavailable' });
            }
        }
    });
    server.headersTimeout = 5_000;
    server.requestTimeout = 10_000;
    return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const port = Number(process.env.NOVAUMKM_HERMES_BRIDGE_PORT ?? 8788);
    const bridge = createBridge({
        token: process.env.NOVAUMKM_HERMES_BRIDGE_TOKEN,
        upstreamKey: process.env.API_SERVER_KEY,
        upstreamPort: Number(process.env.API_SERVER_PORT ?? 8659),
        timeoutMs: Number(process.env.NOVAUMKM_HERMES_TIMEOUT_MS ?? 25_000)
    });
    bridge.listen(port, '127.0.0.1', () => console.log('NovaUMKM Hermes Bridge aktif pada loopback port ' + port + '.'));
}
