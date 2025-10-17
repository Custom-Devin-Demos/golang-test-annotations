import * as core from '@actions/core';
import * as fs from 'fs';
import * as path from 'path';
import LineByLineReader from 'line-by-line';

interface TestEvent {
	Test?: string;
	Package: string;
	Action: 'output' | 'fail' | 'pass' | 'run' | string;
	Output?: string;
}

interface TestData {
	output: string[];
	packageName: string;
	status?: 'FAIL';
}

interface Location {
	file: string;
	startLine: number;
}

interface Message {
	message: string;
	location: Location;
}

try {
	const testResultsPath: string = core.getInput('test-results');

	if (!fs.existsSync(testResultsPath)) {
		core.warning(
			`No file was found with the provided path: ${testResultsPath}.`
		);
		process.exit(0);
	}

	const obj: Record<string, TestData> = {};
	const lr = new LineByLineReader(testResultsPath);

	lr.on('line', function (line: string) {
		const currentLine: TestEvent = JSON.parse(line);
		const testName = currentLine.Test;
		if (typeof testName === 'undefined') {
			return;
		}

		let packageName = currentLine.Package.split('/').slice(3).join('/');
		const key = packageName + '/' + testName;

		if (currentLine.Action === 'output') {
			const output = currentLine.Output;
			if (typeof output === 'undefined') {
				return;
			}

			if (/^(=== RUN|\s*--- (FAIL|PASS): )/.test(output ?? '')) {
				return;
			}

			obj[key] ??= { output: [], packageName };
			obj[key].output.push(output);
		}

		if (currentLine.Action === 'fail') {
			obj[key] ??= { output: [], packageName };
			obj[key].status = 'FAIL';
		}
	});

	lr.on('end', function () {
		const messages: Message[] = [];

		for (const { output, status, packageName } of Object.values(obj)) {
			if (status !== 'FAIL') {
				continue;
			}

			let current: Location | undefined;

			for (const line of output) {
				const m = line.match(/^.*\s+(?<file>\S+\.go):(?<line>\d+): (?<message>.*\n)$/);
				if (m?.groups) {
					const { file: fileMatch, line: lineNum, message: messageMatch } = m.groups as {
						file: string;
						line: string;
						message: string;
					};
					const file = fileMatch && path.isAbsolute(fileMatch) ? fileMatch : path.join(packageName, fileMatch);
					const startLine = Number(lineNum);
					current = { file, startLine };
					messages.push({ message: messageMatch, location: current });
				} else if (current) {
					messages.push({ message: line, location: current });
				}
			}

			if (!current) {
				const testingStackFrame = /(\S+testing\.go):(\d+).*\n?/g;
				const stackFrame = /(?<file>\S+\.go):(?<startLine>\d+).*\n?/g;
				const lastStackFrame = output
					.join('')
					.replace(testingStackFrame, '')
					.match(stackFrame)
					?.pop() ?? '';
				const match = stackFrame.exec(lastStackFrame);
				if (match?.groups) {
					const { file: fileMatch, startLine: startLineStr } = match.groups as {
						file: string;
						startLine: string;
					};
					if (fileMatch !== undefined && startLineStr !== undefined) {
						const file = fileMatch && path.isAbsolute(fileMatch) ? fileMatch : path.join(packageName, fileMatch);
						messages.push({
							message: output.join(''),
							location: { file, startLine: Number(startLineStr) }
						});
					}
				}
			}
		}

		const merged = new Map<string, { message: string; location: Location }>();
		for (const { message, location } of messages) {
			const loc = `${location?.file}:${location?.startLine}`;
			if (merged.has(loc)) {
				const existing = merged.get(loc)!;
				existing.message += '' + message;
			} else {
				merged.set(loc, { message, location });
			}
		}

		[...merged.values()].forEach(({ message, location }) => {
			core.error(message, location);
		});
	});
} catch (error) {
	if (error instanceof Error) {
		core.setFailed(error.message);
	} else {
		core.setFailed(String(error));
	}
}
