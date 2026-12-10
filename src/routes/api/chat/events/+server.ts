import type { RequestHandler } from './$types';
import { addSubscriber, deliverPending, getOnlineUsers, getRecentMessages, removeSubscriber } from '$lib/server/chat-hub';

const encoder = new TextEncoder();

function sseEvent(event: string, data: unknown): Uint8Array {
	return encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export const GET: RequestHandler = ({ locals }) => {
	const user = locals.user!;
	let ctrl: ReadableStreamDefaultController<Uint8Array>;

	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			ctrl = controller;
			controller.enqueue(sseEvent('history', await getRecentMessages()));
			controller.enqueue(sseEvent('presence', getOnlineUsers()));
			addSubscriber(user, controller);
			void deliverPending(user.id).catch(() => {});
		},
		cancel() {
			removeSubscriber(ctrl);
		}
	});

	return new Response(stream, {
		headers: {
			'Content-Type': 'text/event-stream',
			'Cache-Control': 'no-cache',
			Connection: 'keep-alive',
			'X-Accel-Buffering': 'no'
		}
	});
};
