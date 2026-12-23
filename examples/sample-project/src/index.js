import { createApi } from './api.js';
import { config } from './config.js';

const api = createApi(config);
api.listen(config.port);
