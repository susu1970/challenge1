import path from 'node:path';
import { createApp } from './app';

const port = Number(process.env.PORT || 3000);
const dataFilePath = process.env.DATA_FILE_PATH || path.resolve(process.cwd(), 'data', 'demo-db.json');
const frontendPath = process.env.FRONTEND_PATH || path.resolve(process.cwd(), 'public');
const rpName = process.env.RP_NAME || 'Multi Subject Auth Demo';
const rpID = process.env.RP_ID || 'localhost';
const expectedOrigin = process.env.EXPECTED_ORIGIN || `http://localhost:${port}`;

const main = async () => {
  const app = await createApp({
    dataFilePath,
    frontendPath,
    rpName,
    rpID,
    expectedOrigin,
  });

  app.listen(port, () => {
    console.log(`Demo server running on ${expectedOrigin}`);
    console.log(`Passkey RP ID: ${rpID}`);
  });
};

void main();
