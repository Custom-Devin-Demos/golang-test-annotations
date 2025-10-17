declare module 'line-by-line' {
	import { EventEmitter } from 'events';

	class LineByLineReader extends EventEmitter {
		constructor(filePath: string, options?: {
			encoding?: string;
			skipEmptyLines?: boolean;
		});

		on(event: 'line', listener: (line: string) => void): this;
		on(event: 'end', listener: () => void): this;
		on(event: 'error', listener: (error: Error) => void): this;
		pause(): void;
		resume(): void;
		close(): void;
	}

	export = LineByLineReader;
}
