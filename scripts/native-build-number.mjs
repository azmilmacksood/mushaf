import { appendFileSync } from 'node:fs';

const offset = process.env.NATIVE_BUILD_NUMBER_OFFSET;
const runNumber = process.env.GITHUB_RUN_NUMBER;

if (!/^[1-9][0-9]*$/.test(offset ?? '') || !/^[1-9][0-9]*$/.test(runNumber ?? '')) {
  throw new Error('NATIVE_BUILD_NUMBER_OFFSET and GITHUB_RUN_NUMBER must be positive integers');
}

const buildNumber = Number(offset) + Number(runNumber);
// The previous iOS build is 198; Apple's first CFBundleVersion component allows four digits.
if (!Number.isSafeInteger(buildNumber) || Number(offset) < 198 || buildNumber > 9999) {
  throw new Error('Native offset must be at least 198 and offset + run number must not exceed 9999');
}

if (!process.env.GITHUB_ENV) {
  throw new Error('GITHUB_ENV is required to pass the build number to native build steps');
}

appendFileSync(process.env.GITHUB_ENV, `NATIVE_BUILD_NUMBER=${buildNumber}\n`);
console.log(`Native store build number: ${buildNumber}`);
