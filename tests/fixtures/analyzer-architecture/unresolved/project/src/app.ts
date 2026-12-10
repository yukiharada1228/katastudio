import { ok } from '@lib/ok.ts';
import { missing } from '@lib/missing.ts';
import { gone } from './missing.ts';
import { z } from 'kata-fixture-not-installed';
import { readFileSync } from 'node:fs';
import './styles.css';

export const all = [ok, missing, gone, z, readFileSync];
