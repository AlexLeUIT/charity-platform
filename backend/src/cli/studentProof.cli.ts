import { createStudentProof } from '../services/studentProof.service';
import { emitJson } from '../utils/serviceOutput';
import { readJsonInput } from '../utils/jsonInput';

async function runStudentProofCli(args: string[] = process.argv.slice(2)) {
  const [inputPath, outputPath] = args;

  emitJson(outputPath, createStudentProof(readJsonInput(inputPath)));
}

export { runStudentProofCli };

if (require.main === module) {
  runStudentProofCli().catch(require('./errorHandler').handleCliError);
}
