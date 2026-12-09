import {mkdir,writeFile} from 'node:fs/promises';
await mkdir('dist',{recursive:true});
await writeFile('dist/index.html','<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>Gesloten technische proef</title><p>Technische testomgeving zonder gegevens.</p></html>\n');
