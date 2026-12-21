#!/usr/bin/env node
import { main } from "../dist/kael.js";

process.exitCode = await main(process.argv.slice(2));
