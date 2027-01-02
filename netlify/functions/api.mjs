var __defProp = Object.defineProperty;
var __export = (target, all2) => {
  for (var name in all2)
    __defProp(target, name, { get: all2[name], enumerable: true });
};

// node_modules/@netlify/blobs/dist/main.js
var main_exports = {};
__export(main_exports, {
  connectLambda: () => connectLambda,
  getDeployStore: () => getDeployStore,
  getStore: () => getStore,
  listStores: () => listStores,
  setEnvironmentContext: () => setEnvironmentContext
});

// node_modules/@netlify/runtime-utils/dist/main.js
var getString = (input) => typeof input === "string" ? input : JSON.stringify(input);
var base64Decode = globalThis.Buffer ? (input) => Buffer.from(input, "base64").toString() : (input) => atob(input);
var base64Encode = globalThis.Buffer ? (input) => Buffer.from(getString(input)).toString("base64") : (input) => btoa(getString(input));
var getEnvironment = () => {
  const { Deno, Netlify: Netlify2, process: process2 } = globalThis;
  return Netlify2?.env ?? Deno?.env ?? {
    delete: (key) => delete process2?.env[key],
    get: (key) => process2?.env[key],
    has: (key) => Boolean(process2?.env[key]),
    set: (key, value) => {
      if (process2?.env) {
        process2.env[key] = value;
      }
    },
    toObject: () => process2?.env ?? {}
  };
};

// node_modules/@netlify/otel/dist/main.js
var GET_TRACER = "__netlify__getTracer";
var getTracer = (name, version) => {
  return globalThis[GET_TRACER]?.(name, version);
};
function withActiveSpan(tracer, name, optionsOrFn, contextOrFn, fn) {
  const func = typeof contextOrFn === "function" ? contextOrFn : typeof optionsOrFn === "function" ? optionsOrFn : fn;
  if (!func) {
    throw new Error("function to execute with active span is missing");
  }
  if (!tracer) {
    return func();
  }
  return tracer.withActiveSpan(name, optionsOrFn, contextOrFn, func);
}

// node_modules/@netlify/blobs/dist/chunk-FWVYH726.js
var getEnvironmentContext = () => {
  const context = globalThis.netlifyBlobsContext || getEnvironment().get("NETLIFY_BLOBS_CONTEXT");
  if (typeof context !== "string" || !context) {
    return {};
  }
  const data = base64Decode(context);
  try {
    return JSON.parse(data);
  } catch {
  }
  return {};
};
var setEnvironmentContext = (context) => {
  const encodedContext = base64Encode(JSON.stringify(context));
  getEnvironment().set("NETLIFY_BLOBS_CONTEXT", encodedContext);
};
var MissingBlobsEnvironmentError = class extends Error {
  constructor(requiredProperties) {
    super(
      `The environment has not been configured to use Netlify Blobs. To use it manually, supply the following properties when creating a store: ${requiredProperties.join(
        ", "
      )}`
    );
    this.name = "MissingBlobsEnvironmentError";
  }
};
var BASE64_PREFIX = "b64;";
var METADATA_HEADER_INTERNAL = "x-amz-meta-user";
var METADATA_HEADER_EXTERNAL = "netlify-blobs-metadata";
var METADATA_MAX_SIZE = 2 * 1024;
var encodeMetadata = (metadata) => {
  if (!metadata) {
    return null;
  }
  const encodedObject = base64Encode(JSON.stringify(metadata));
  const payload = `b64;${encodedObject}`;
  if (METADATA_HEADER_EXTERNAL.length + payload.length > METADATA_MAX_SIZE) {
    throw new Error("Metadata object exceeds the maximum size");
  }
  return payload;
};
var decodeMetadata = (header) => {
  if (!header?.startsWith(BASE64_PREFIX)) {
    return {};
  }
  const encodedData = header.slice(BASE64_PREFIX.length);
  const decodedData = base64Decode(encodedData);
  const metadata = JSON.parse(decodedData);
  return metadata;
};
var getMetadataFromResponse = (response) => {
  if (!response.headers) {
    return {};
  }
  const value = response.headers.get(METADATA_HEADER_EXTERNAL) || response.headers.get(METADATA_HEADER_INTERNAL);
  try {
    return decodeMetadata(value);
  } catch {
    throw new Error(
      "An internal error occurred while trying to retrieve the metadata for an entry. Please try updating to the latest version of the Netlify Blobs client."
    );
  }
};
var NF_ERROR = "x-nf-error";
var NF_REQUEST_ID = "x-nf-request-id";
var DEPLOY_STORE_PREFIX = "deploy:";
var SITE_STORE_PREFIX = "site:";
var isDeniedWrite = (res, { method, storeName }) => (res.status === 401 || res.status === 403) && (method === "put" || method === "delete") && storeName !== void 0 && !storeName.startsWith(DEPLOY_STORE_PREFIX);
var blobsErrorMessage = (res, context) => {
  let details = res.headers.get(NF_ERROR) || `${res.status} status code`;
  if (res.headers.has(NF_REQUEST_ID)) {
    details += `, ID: ${res.headers.get(NF_REQUEST_ID)}`;
  }
  if (isDeniedWrite(res, context)) {
    const storeName = context.storeName?.startsWith(SITE_STORE_PREFIX) ? context.storeName.slice(SITE_STORE_PREFIX.length) : context.storeName;
    return `Netlify Blobs could not write to store '${storeName}' (${details}). Builds and build plugins can only write to deploy-specific stores: use 'getDeployStore' instead of 'getStore', or pass a 'token' with write access to the store. If this code is not running in a build, check that the token and site ID are valid. See https://docs.netlify.com/build/data-and-storage/netlify-blobs/#deploy-specific-stores`;
  }
  return `Netlify Blobs has generated an internal error (${details})`;
};
var BlobsInternalError = class extends Error {
  constructor(res, context = {}) {
    super(blobsErrorMessage(res, context));
    this.name = "BlobsInternalError";
  }
};
var collectIterator = async (iterator) => {
  const result = [];
  for await (const item of iterator) {
    result.push(item);
  }
  return result;
};
function withSpan(span, name, fn) {
  if (span) return fn(span);
  return withActiveSpan(getTracer(), name, (span2) => {
    return fn(span2);
  });
}
var BlobsConsistencyError = class extends Error {
  constructor() {
    super(
      `Netlify Blobs has failed to perform a read using strong consistency because the environment has not been configured with a 'uncachedEdgeURL' property`
    );
    this.name = "BlobsConsistencyError";
  }
};
var REGION_AUTO = "auto";
var regions = {
  "us-east-1": true,
  "us-east-2": true,
  "eu-central-1": true,
  "ap-southeast-1": true,
  "ap-southeast-2": true
};
var isValidRegion = (input) => Object.keys(regions).includes(input);
var InvalidBlobsRegionError = class extends Error {
  constructor(region) {
    super(
      `${region} is not a supported Netlify Blobs region. Supported values are: ${Object.keys(regions).join(", ")}.`
    );
    this.name = "InvalidBlobsRegionError";
  }
};
var DEFAULT_RETRY_DELAY = getEnvironment().get("NODE_ENV") === "test" ? 1 : 5e3;
var MIN_RETRY_DELAY = 1e3;
var MAX_RETRY = 5;
var RATE_LIMIT_HEADER = "X-RateLimit-Reset";
var fetchAndRetry = async (fetch2, url, options, attemptsLeft = MAX_RETRY) => {
  try {
    const res = await fetch2(url, options);
    if (attemptsLeft > 0 && (res.status === 429 || res.status >= 500)) {
      const delay = getDelay(res.headers.get(RATE_LIMIT_HEADER));
      await sleep(delay);
      return fetchAndRetry(fetch2, url, options, attemptsLeft - 1);
    }
    return res;
  } catch (error) {
    if (attemptsLeft === 0) {
      throw error;
    }
    const delay = getDelay();
    await sleep(delay);
    return fetchAndRetry(fetch2, url, options, attemptsLeft - 1);
  }
};
var getDelay = (rateLimitReset) => {
  if (!rateLimitReset) {
    return DEFAULT_RETRY_DELAY;
  }
  return Math.max(Number(rateLimitReset) * 1e3 - Date.now(), MIN_RETRY_DELAY);
};
var sleep = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});
var SIGNED_URL_ACCEPT_HEADER = "application/json;type=signed-url";
var Client = class {
  constructor({ apiURL, consistency, edgeURL, fetch: fetch2, region, siteID, token, uncachedEdgeURL }) {
    this.apiURL = apiURL;
    this.consistency = consistency ?? "eventual";
    this.edgeURL = edgeURL;
    this.fetch = fetch2 ?? globalThis.fetch;
    this.region = region;
    this.siteID = siteID;
    this.token = token;
    this.uncachedEdgeURL = uncachedEdgeURL;
    if (!this.fetch) {
      throw new Error(
        "Netlify Blobs could not find a `fetch` client in the global scope. You can either update your runtime to a version that includes `fetch` (like Node.js 18.0.0 or above), or you can supply your own implementation using the `fetch` property."
      );
    }
  }
  async getFinalRequest({
    consistency: opConsistency,
    key,
    metadata,
    method,
    parameters = {},
    storeName
  }) {
    const encodedMetadata = encodeMetadata(metadata);
    const consistency = opConsistency ?? this.consistency;
    let urlPath = `/${this.siteID}`;
    if (storeName) {
      urlPath += `/${storeName}`;
    }
    if (key) {
      urlPath += `/${key}`;
    }
    if (this.edgeURL) {
      if (consistency === "strong" && !this.uncachedEdgeURL) {
        throw new BlobsConsistencyError();
      }
      const headers = {
        authorization: `Bearer ${this.token}`
      };
      if (encodedMetadata) {
        headers[METADATA_HEADER_INTERNAL] = encodedMetadata;
      }
      if (this.region) {
        urlPath = `/region:${this.region}${urlPath}`;
      }
      const url2 = new URL(urlPath, consistency === "strong" ? this.uncachedEdgeURL : this.edgeURL);
      for (const key2 in parameters) {
        url2.searchParams.set(key2, parameters[key2]);
      }
      return {
        headers,
        url: url2.toString()
      };
    }
    const apiHeaders = { authorization: `Bearer ${this.token}` };
    const url = new URL(`/api/v1/blobs${urlPath}`, this.apiURL ?? "https://api.netlify.com");
    for (const key2 in parameters) {
      url.searchParams.set(key2, parameters[key2]);
    }
    if (this.region) {
      url.searchParams.set("region", this.region);
    }
    if (storeName === void 0 || key === void 0) {
      return {
        headers: apiHeaders,
        url: url.toString()
      };
    }
    if (encodedMetadata) {
      apiHeaders[METADATA_HEADER_EXTERNAL] = encodedMetadata;
    }
    if (method === "head" || method === "delete") {
      return {
        headers: apiHeaders,
        url: url.toString()
      };
    }
    const res = await this.fetch(url.toString(), {
      headers: { ...apiHeaders, accept: SIGNED_URL_ACCEPT_HEADER },
      method
    });
    if (res.status !== 200) {
      throw new BlobsInternalError(res, { method, storeName });
    }
    const { url: signedURL } = await res.json();
    const userHeaders = encodedMetadata ? { [METADATA_HEADER_INTERNAL]: encodedMetadata } : void 0;
    return {
      headers: userHeaders,
      url: signedURL
    };
  }
  async makeRequest({
    body,
    conditions = {},
    consistency,
    headers: extraHeaders,
    key,
    metadata,
    method,
    parameters,
    storeName
  }) {
    const { headers: baseHeaders = {}, url } = await this.getFinalRequest({
      consistency,
      key,
      metadata,
      method,
      parameters,
      storeName
    });
    const headers = {
      ...baseHeaders,
      ...extraHeaders
    };
    if (method === "put") {
      headers["cache-control"] = "max-age=0, stale-while-revalidate=60";
    }
    if ("onlyIfMatch" in conditions && conditions.onlyIfMatch) {
      headers["if-match"] = conditions.onlyIfMatch;
    } else if ("onlyIfNew" in conditions && conditions.onlyIfNew) {
      headers["if-none-match"] = "*";
    }
    const options = {
      body,
      headers,
      method
    };
    if (body instanceof ReadableStream) {
      options.duplex = "half";
    }
    return fetchAndRetry(this.fetch, url, options);
  }
};
var getClientOptions = (options, contextOverride) => {
  const context = contextOverride ?? getEnvironmentContext();
  const siteID = context.siteID ?? options.siteID;
  const token = context.token ?? options.token;
  if (!siteID || !token) {
    throw new MissingBlobsEnvironmentError(["siteID", "token"]);
  }
  if (options.region !== void 0 && !isValidRegion(options.region)) {
    throw new InvalidBlobsRegionError(options.region);
  }
  const clientOptions = {
    apiURL: context.apiURL ?? options.apiURL,
    consistency: options.consistency,
    edgeURL: context.edgeURL ?? options.edgeURL,
    fetch: options.fetch,
    region: options.region,
    siteID,
    token,
    uncachedEdgeURL: context.uncachedEdgeURL ?? options.uncachedEdgeURL
  };
  return clientOptions;
};

// node_modules/@netlify/blobs/dist/main.js
var connectLambda = (event) => {
  const rawData = base64Decode(event.blobs);
  const data = JSON.parse(rawData);
  const environmentContext = {
    deployID: event.headers["x-nf-deploy-id"],
    edgeURL: data.url,
    siteID: event.headers["x-nf-site-id"],
    token: data.token
  };
  setEnvironmentContext(environmentContext);
};
var LEGACY_STORE_INTERNAL_PREFIX = "netlify-internal/legacy-namespace/";
var STATUS_OK = 200;
var STATUS_PRE_CONDITION_FAILED = 412;
var Store = class _Store {
  constructor(options) {
    this.client = options.client;
    if ("deployID" in options) {
      _Store.validateDeployID(options.deployID);
      let name = DEPLOY_STORE_PREFIX + options.deployID;
      if (options.name) {
        name += `:${options.name}`;
      }
      this.name = name;
    } else if (options.name.startsWith(LEGACY_STORE_INTERNAL_PREFIX)) {
      const storeName = options.name.slice(LEGACY_STORE_INTERNAL_PREFIX.length);
      _Store.validateStoreName(storeName);
      this.name = storeName;
    } else {
      _Store.validateStoreName(options.name);
      this.name = SITE_STORE_PREFIX + options.name;
    }
  }
  async delete(key) {
    const res = await this.client.makeRequest({ key, method: "delete", storeName: this.name });
    if (![200, 204, 404].includes(res.status)) {
      throw new BlobsInternalError(res, { method: "delete", storeName: this.name });
    }
  }
  async deleteAll() {
    let totalDeletedBlobs = 0;
    let hasMore = true;
    while (hasMore) {
      const res = await this.client.makeRequest({ method: "delete", storeName: this.name });
      if (res.status !== 200) {
        throw new BlobsInternalError(res, { method: "delete", storeName: this.name });
      }
      const data = await res.json();
      if (typeof data.blobs_deleted !== "number") {
        throw new BlobsInternalError(res);
      }
      totalDeletedBlobs += data.blobs_deleted;
      hasMore = typeof data.has_more === "boolean" && data.has_more;
    }
    return {
      deletedBlobs: totalDeletedBlobs
    };
  }
  async get(key, options) {
    return withSpan(options?.span, "blobs.get", async (span) => {
      const { consistency, type } = options ?? {};
      span?.setAttributes({
        "blobs.store": this.name,
        "blobs.key": key,
        "blobs.type": type,
        "blobs.method": "GET",
        "blobs.consistency": consistency
      });
      const res = await this.client.makeRequest({
        consistency,
        key,
        method: "get",
        storeName: this.name
      });
      span?.setAttributes({
        "blobs.response.body.size": res.headers.get("content-length") ?? void 0,
        "blobs.response.status": res.status
      });
      if (res.status === 404) {
        return null;
      }
      if (res.status !== 200) {
        throw new BlobsInternalError(res);
      }
      if (type === void 0 || type === "text") {
        return res.text();
      }
      if (type === "arrayBuffer") {
        return res.arrayBuffer();
      }
      if (type === "blob") {
        return res.blob();
      }
      if (type === "json") {
        return res.json();
      }
      if (type === "stream") {
        return res.body;
      }
      throw new BlobsInternalError(res);
    });
  }
  async getMetadata(key, options = {}) {
    return withSpan(options?.span, "blobs.getMetadata", async (span) => {
      span?.setAttributes({
        "blobs.store": this.name,
        "blobs.key": key,
        "blobs.method": "HEAD",
        "blobs.consistency": options.consistency
      });
      const res = await this.client.makeRequest({
        consistency: options.consistency,
        key,
        method: "head",
        storeName: this.name
      });
      span?.setAttributes({
        "blobs.response.status": res.status
      });
      if (res.status === 404) {
        return null;
      }
      if (res.status !== 200 && res.status !== 304) {
        throw new BlobsInternalError(res);
      }
      const etag = res?.headers.get("etag") ?? void 0;
      const metadata = getMetadataFromResponse(res);
      const result = {
        etag,
        metadata
      };
      return result;
    });
  }
  async getWithMetadata(key, options) {
    return withSpan(options?.span, "blobs.getWithMetadata", async (span) => {
      const { consistency, etag: requestETag, type } = options ?? {};
      const headers = requestETag ? { "if-none-match": requestETag } : void 0;
      span?.setAttributes({
        "blobs.store": this.name,
        "blobs.key": key,
        "blobs.method": "GET",
        "blobs.consistency": options?.consistency,
        "blobs.type": type,
        "blobs.request.etag": requestETag
      });
      const res = await this.client.makeRequest({
        consistency,
        headers,
        key,
        method: "get",
        storeName: this.name
      });
      const responseETag = res?.headers.get("etag") ?? void 0;
      span?.setAttributes({
        "blobs.response.body.size": res.headers.get("content-length") ?? void 0,
        "blobs.response.etag": responseETag,
        "blobs.response.status": res.status
      });
      if (res.status === 404) {
        return null;
      }
      if (res.status !== 200 && res.status !== 304) {
        throw new BlobsInternalError(res);
      }
      const metadata = getMetadataFromResponse(res);
      const result = {
        etag: responseETag,
        metadata
      };
      if (res.status === 304 && requestETag) {
        return { data: null, ...result };
      }
      if (type === void 0 || type === "text") {
        return { data: await res.text(), ...result };
      }
      if (type === "arrayBuffer") {
        return { data: await res.arrayBuffer(), ...result };
      }
      if (type === "blob") {
        return { data: await res.blob(), ...result };
      }
      if (type === "json") {
        return { data: await res.json(), ...result };
      }
      if (type === "stream") {
        return { data: res.body, ...result };
      }
      throw new Error(`Invalid 'type' property: ${type}. Expected: arrayBuffer, blob, json, stream, or text.`);
    });
  }
  list(options = {}) {
    return withSpan(options.span, "blobs.list", (span) => {
      span?.setAttributes({
        "blobs.store": this.name,
        "blobs.method": "GET",
        "blobs.list.paginate": options.paginate ?? false
      });
      const iterator = this.getListIterator(options);
      if (options.paginate) {
        return iterator;
      }
      return collectIterator(iterator).then(
        (items) => items.reduce(
          (acc, item) => ({
            blobs: [...acc.blobs, ...item.blobs],
            directories: [...acc.directories, ...item.directories]
          }),
          { blobs: [], directories: [] }
        )
      );
    });
  }
  async set(key, data, options = {}) {
    return withSpan(options.span, "blobs.set", async (span) => {
      span?.setAttributes({
        "blobs.store": this.name,
        "blobs.key": key,
        "blobs.method": "PUT",
        "blobs.data.size": typeof data == "string" ? data.length : data instanceof Blob ? data.size : data.byteLength,
        "blobs.data.type": typeof data == "string" ? "string" : data instanceof Blob ? "blob" : "arrayBuffer",
        "blobs.atomic": Boolean(options.onlyIfMatch ?? options.onlyIfNew)
      });
      _Store.validateKey(key);
      const conditions = _Store.getConditions(options);
      const res = await this.client.makeRequest({
        conditions,
        body: data,
        key,
        metadata: options.metadata,
        method: "put",
        storeName: this.name
      });
      const etag = res.headers.get("etag") ?? "";
      span?.setAttributes({
        "blobs.response.etag": etag,
        "blobs.response.status": res.status
      });
      if (conditions) {
        return res.status === STATUS_PRE_CONDITION_FAILED ? { modified: false } : { etag, modified: true };
      }
      if (res.status === STATUS_OK) {
        return {
          etag,
          modified: true
        };
      }
      throw new BlobsInternalError(res, { method: "put", storeName: this.name });
    });
  }
  async setJSON(key, data, options = {}) {
    return withSpan(options.span, "blobs.setJSON", async (span) => {
      span?.setAttributes({
        "blobs.store": this.name,
        "blobs.key": key,
        "blobs.method": "PUT",
        "blobs.data.type": "json",
        "blobs.atomic": Boolean(options.onlyIfMatch ?? options.onlyIfNew)
      });
      _Store.validateKey(key);
      const conditions = _Store.getConditions(options);
      const payload = JSON.stringify(data);
      const headers = {
        "content-type": "application/json"
      };
      const res = await this.client.makeRequest({
        conditions,
        body: payload,
        headers,
        key,
        metadata: options.metadata,
        method: "put",
        storeName: this.name
      });
      const etag = res.headers.get("etag") ?? "";
      span?.setAttributes({
        "blobs.response.etag": etag,
        "blobs.response.status": res.status
      });
      if (conditions) {
        return res.status === STATUS_PRE_CONDITION_FAILED ? { modified: false } : { etag, modified: true };
      }
      if (res.status === STATUS_OK) {
        return {
          etag,
          modified: true
        };
      }
      throw new BlobsInternalError(res, { method: "put", storeName: this.name });
    });
  }
  static formatListResultBlob(result) {
    if (!result.key) {
      return null;
    }
    return {
      etag: result.etag,
      key: result.key
    };
  }
  static getConditions(options) {
    if ("onlyIfMatch" in options && "onlyIfNew" in options) {
      throw new Error(
        `The 'onlyIfMatch' and 'onlyIfNew' options are mutually exclusive. Using 'onlyIfMatch' will make the write succeed only if there is an entry for the key with the given content, while 'onlyIfNew' will make the write succeed only if there is no entry for the key.`
      );
    }
    if ("onlyIfMatch" in options && options.onlyIfMatch) {
      if (typeof options.onlyIfMatch !== "string") {
        throw new Error(`The 'onlyIfMatch' property expects a string representing an ETag.`);
      }
      return {
        onlyIfMatch: options.onlyIfMatch
      };
    }
    if ("onlyIfNew" in options && options.onlyIfNew) {
      if (typeof options.onlyIfNew !== "boolean") {
        throw new Error(
          `The 'onlyIfNew' property expects a boolean indicating whether the write should fail if an entry for the key already exists.`
        );
      }
      return {
        onlyIfNew: true
      };
    }
  }
  static validateKey(key) {
    if (key === "") {
      throw new Error("Blob key must not be empty.");
    }
    if (key.startsWith("/") || key.startsWith("%2F")) {
      throw new Error("Blob key must not start with forward slash (/).");
    }
    if (new TextEncoder().encode(key).length > 600) {
      throw new Error(
        "Blob key must be a sequence of Unicode characters whose UTF-8 encoding is at most 600 bytes long."
      );
    }
  }
  static validateDeployID(deployID) {
    if (!/^\w{1,24}$/.test(deployID)) {
      throw new Error(`'${deployID}' is not a valid Netlify deploy ID.`);
    }
  }
  static validateStoreName(name) {
    if (name.includes("/") || name.includes("%2F")) {
      throw new Error("Store name must not contain forward slashes (/).");
    }
    if (new TextEncoder().encode(name).length > 64) {
      throw new Error(
        "Store name must be a sequence of Unicode characters whose UTF-8 encoding is at most 64 bytes long."
      );
    }
  }
  getListIterator(options) {
    const { client, name: storeName } = this;
    const parameters = {};
    if (options?.prefix) {
      parameters.prefix = options.prefix;
    }
    if (options?.directories) {
      parameters.directories = "true";
    }
    return {
      [Symbol.asyncIterator]() {
        let currentCursor = null;
        let done = false;
        return {
          async next() {
            return withSpan(options?.span, "blobs.list.next", async (span) => {
              span?.setAttributes({
                "blobs.store": storeName,
                "blobs.method": "GET",
                "blobs.list.paginate": options?.paginate ?? false,
                "blobs.list.done": done,
                "blobs.list.cursor": currentCursor ?? void 0
              });
              if (done) {
                return { done: true, value: void 0 };
              }
              const nextParameters = { ...parameters };
              if (currentCursor !== null) {
                nextParameters.cursor = currentCursor;
              }
              const res = await client.makeRequest({
                method: "get",
                parameters: nextParameters,
                storeName
              });
              span?.setAttributes({
                "blobs.response.status": res.status
              });
              let blobs = [];
              let directories = [];
              if (![200, 204, 404].includes(res.status)) {
                throw new BlobsInternalError(res);
              }
              if (res.status === 404) {
                done = true;
              } else {
                const page = await res.json();
                if (page.next_cursor) {
                  currentCursor = page.next_cursor;
                } else {
                  done = true;
                }
                blobs = (page.blobs ?? []).map(_Store.formatListResultBlob).filter(Boolean);
                directories = page.directories ?? [];
              }
              return {
                done: false,
                value: {
                  blobs,
                  directories
                }
              };
            });
          }
        };
      }
    };
  }
};
var getDeployStore = (input = {}, options) => {
  const context = getEnvironmentContext();
  const mergedOptions = typeof input === "string" ? { ...options, name: input } : input;
  const deployID = mergedOptions.deployID ?? context.deployID;
  if (!deployID) {
    throw new MissingBlobsEnvironmentError(["deployID"]);
  }
  const clientOptions = getClientOptions(mergedOptions, context);
  if (!clientOptions.region) {
    if (clientOptions.edgeURL || clientOptions.uncachedEdgeURL) {
      if (!context.primaryRegion) {
        throw new Error(
          "When accessing a deploy store, the Netlify Blobs client needs to be configured with a region, and one was not found in the environment. To manually set the region, set the `region` property in the `getDeployStore` options. If you are using the Netlify CLI, you may have an outdated version; run `npm install -g netlify-cli@latest` to update and try again."
        );
      }
      clientOptions.region = context.primaryRegion;
    } else {
      clientOptions.region = REGION_AUTO;
    }
  }
  const client = new Client(clientOptions);
  return new Store({ client, deployID, name: mergedOptions.name });
};
var getStore = (input, options) => {
  if (typeof input === "string") {
    const contextOverride = options?.siteID && options?.token ? { siteID: options?.siteID, token: options?.token } : void 0;
    const clientOptions = getClientOptions(options ?? {}, contextOverride);
    const client = new Client(clientOptions);
    return new Store({ client, name: input });
  }
  if (typeof input?.name === "string") {
    const { name } = input;
    const contextOverride = input?.siteID && input?.token ? { siteID: input?.siteID, token: input?.token } : void 0;
    const clientOptions = getClientOptions(input, contextOverride);
    if (!name) {
      throw new MissingBlobsEnvironmentError(["name"]);
    }
    const client = new Client(clientOptions);
    return new Store({ client, name });
  }
  if (typeof input?.deployID === "string") {
    const clientOptions = getClientOptions(input);
    const { deployID } = input;
    if (!deployID) {
      throw new MissingBlobsEnvironmentError(["deployID"]);
    }
    const client = new Client(clientOptions);
    return new Store({ client, deployID });
  }
  throw new Error(
    "The `getStore` method requires the name of the store as a string or as the `name` property of an options object"
  );
};
function listStores(options = {}) {
  const context = getEnvironmentContext();
  const clientOptions = getClientOptions(options, context);
  const client = new Client(clientOptions);
  const iterator = getListIterator(client, SITE_STORE_PREFIX);
  if (options.paginate) {
    return iterator;
  }
  return collectIterator(iterator).then((results) => ({ stores: results.flatMap((page) => page.stores) }));
}
var formatListStoreResponse = (stores) => stores.filter((store) => !store.startsWith(DEPLOY_STORE_PREFIX)).map((store) => store.startsWith(SITE_STORE_PREFIX) ? store.slice(SITE_STORE_PREFIX.length) : store);
var getListIterator = (client, prefix) => {
  const parameters = {
    prefix
  };
  return {
    [Symbol.asyncIterator]() {
      let currentCursor = null;
      let done = false;
      return {
        async next() {
          if (done) {
            return { done: true, value: void 0 };
          }
          const nextParameters = { ...parameters };
          if (currentCursor !== null) {
            nextParameters.cursor = currentCursor;
          }
          const res = await client.makeRequest({
            method: "get",
            parameters: nextParameters
          });
          if (res.status === 404) {
            return { done: true, value: void 0 };
          }
          const page = await res.json();
          if (page.next_cursor) {
            currentCursor = page.next_cursor;
          } else {
            done = true;
          }
          return {
            done: false,
            value: {
              ...page,
              stores: formatListStoreResponse(page.stores)
            }
          };
        }
      };
    }
  };
};

// netlify/functions-src/core.mjs
var core_exports = {};
__export(core_exports, {
  LOADER_COMPAT: () => LOADER_COMPAT,
  default: () => core_default
});

// netlify/functions-src/risk.mjs
var ST = { LEARN: 0, GREEN: 1, AMBER: 2, RED: 3 };
var F = { BOOT: 1, NEWSACK: 2, BUTTON: 4, NOLINK: 8, LINKUP: 16, CAL: 32, SENSOR: 64 };
var WHY = { RISE: 1, RATE: 2, DAMP: 4, ABS: 8, LONG: 16 };
var RISK_DEFAULT = {
  learn_h: 24,
  amber_rise_ppm: 250,
  red_rise_ppm: 900,
  amber_rate_pph: 40,
  amber_abs_ppm: 1200,
  red_abs_ppm: 2500,
  damp_rh: 70,
  damp_temp_c: 25,
  damp_h: 2,
  red_sustain_h: 36,
  clear_h: 3,
  confirm: 2
};
var z = (n) => Array(n).fill(0);
var clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
function riskNew(t = 0) {
  return {
    start_t: t,
    last_t: 0,
    damp_t: 0,
    high_t: 0,
    clear_t: 0,
    med: [],
    med_i: 0,
    lsum: z(8),
    ln: z(8),
    qsum: z(2),
    qn: z(2),
    mean: 0,
    var: 0,
    anchor: 0,
    cyc: z(8),
    hist: z(7),
    hist_t: 0,
    hist_n: 0,
    rise: 0,
    rate: 0,
    state: 0,
    why: 0,
    amber_n: 0,
    red_n: 0
  };
}
function median(s, v) {
  s.med[s.med_i] = v;
  s.med_i = (s.med_i + 1) % 5;
  const a = [...s.med].sort((x, y) => x - y);
  return a[a.length - 1 >> 1];
}
function finishLearning(s) {
  const n = s.ln.reduce((a, b) => a + b, 0);
  s.mean = n ? s.lsum.reduce((a, b) => a + b, 0) / n : 420;
  const q0 = s.qn[0] ? s.qsum[0] / s.qn[0] : s.mean, q1 = s.qn[1] ? s.qsum[1] / s.qn[1] : s.mean;
  if (q1 - q0 > 120) s.mean = q0;
  else for (let i = 0; i < 8; i++) s.cyc[i] = s.ln[i] >= 4 ? clamp(s.lsum[i] / s.ln[i] - s.mean, -100, 100) : 0;
  s.anchor = s.mean;
  s.var = 900;
}
function baselineAt(s, c, t) {
  if (!s || s.state === ST.LEARN || !s.mean) return null;
  return { mean: s.mean + s.cyc[Math.floor(t % 86400 / 10800)], amber: Math.max(c.amber_rise_ppm, 4 * Math.sqrt(s.var)) };
}
function riskStep(s, c, row) {
  const [t, co2, rh, temp, , , flags] = row;
  if (!s.start_t || flags & F.NEWSACK) Object.assign(s, riskNew(t));
  if (co2 == null || rh == null || temp == null || flags & F.SENSOR || t <= s.last_t) return s.state;
  let dt = s.last_t ? (t - s.last_t) / 3600 : 0.25;
  if (dt > 6) dt = 6;
  s.last_t = t;
  const v = median(s, co2), slot = Math.floor(t % 86400 / 10800), age = (t - s.start_t) / 3600;
  let damp = false;
  if (rh >= c.damp_rh && temp >= c.damp_temp_c) {
    if (!s.damp_t) s.damp_t = t;
    damp = t - s.damp_t >= c.damp_h * 3600;
  } else if (rh < c.damp_rh - 3 || temp < c.damp_temp_c - 1) s.damp_t = 0;
  else damp = s.state === ST.AMBER && !!s.damp_t;
  if (s.state === ST.LEARN) {
    s.red_n = v >= c.red_abs_ppm && s.med.length >= 3 ? s.red_n + 1 : 0;
    if (s.red_n > c.confirm) {
      finishLearning(s);
      s.state = ST.RED;
      s.why = WHY.ABS;
      return s.state;
    }
    s.lsum[slot] += v;
    s.ln[slot]++;
    if (age < c.learn_h / 4) {
      s.qsum[0] += v;
      s.qn[0]++;
    } else if (age >= c.learn_h * 3 / 4) {
      s.qsum[1] += v;
      s.qn[1]++;
    }
    if (age < c.learn_h) return s.state;
    finishLearning(s);
    s.state = ST.GREEN;
  }
  const rise = s.rise = v - (s.mean + s.cyc[slot]);
  if (!s.hist_n || t - s.hist_t >= 3600) {
    s.hist = [rise, ...s.hist.slice(0, 6)];
    s.hist_t = t;
    if (s.hist_n < 7) s.hist_n++;
    s.rate = s.hist_n === 7 ? (s.hist[0] - s.hist[6]) / 6 : 0;
  }
  const amberAt = Math.max(c.amber_rise_ppm, 4 * Math.sqrt(s.var)), redAt = Math.max(c.red_rise_ppm, amberAt * 2);
  let why = 0;
  if (rise >= amberAt) why |= WHY.RISE;
  if (s.rate >= c.amber_rate_pph && rise >= amberAt / 2) why |= WHY.RATE;
  if (v >= c.amber_abs_ppm) why |= WHY.ABS;
  if (damp) why |= WHY.DAMP;
  if (rise >= amberAt * 1.5) {
    if (!s.high_t) s.high_t = t;
  } else if (rise < amberAt) s.high_t = 0;
  const sustained = !!s.high_t && t - s.high_t >= c.red_sustain_h * 3600;
  s.red_n = rise >= redAt || v >= c.red_abs_ppm || sustained ? Math.min(250, s.red_n + 1) : 0;
  s.amber_n = why ? Math.min(250, s.amber_n + 1) : 0;
  if (s.state === ST.RED) return s.state;
  if (s.red_n > c.confirm) {
    s.state = ST.RED;
    s.why = why | (sustained ? WHY.LONG : 0);
    return s.state;
  }
  if (s.state === ST.GREEN && s.amber_n >= c.confirm) {
    s.state = ST.AMBER;
    s.why = why;
    s.clear_t = 0;
  } else if (s.state === ST.AMBER) {
    if (why) s.why = why;
    if (why || rise >= amberAt * 0.6) s.clear_t = 0;
    else if (!s.clear_t) s.clear_t = t;
    else if (t - s.clear_t >= c.clear_h * 3600) {
      s.state = ST.GREEN;
      s.why = 0;
    }
  }
  if (s.state === ST.GREEN && rise < amberAt * 0.5) {
    const a = dt / 120;
    s.mean = clamp(s.mean + a * rise, 300, s.anchor + 100);
    s.cyc[slot] = clamp(s.cyc[slot] + 4 * a * rise, -100, 100);
    s.var = clamp(s.var + a * (rise * rise - s.var), 100, 1e4);
  }
  return s.state;
}

// netlify/functions-src/strings.mjs
var LANGS = ["en", "hi", "bn", "mr", "te", "ta", "gu", "ur", "kn", "or", "ml", "pa", "as"];
var S = {
  en: ["AMBER: use this sack first", "RED: do not feed this sack", "Feed this sack first, within 2\u20133 days, or spread it in the sun to dry.", "Do not feed this to animals. Keep it away from the other sacks.", "Sack", "Time"],
  hi: ["\u092A\u0940\u0932\u093E: \u092F\u0939 \u092C\u094B\u0930\u0940 \u092A\u0939\u0932\u0947 \u0907\u0938\u094D\u0924\u0947\u092E\u093E\u0932 \u0915\u0930\u0947\u0902", "\u0932\u093E\u0932: \u092F\u0939 \u092C\u094B\u0930\u0940 \u092A\u0936\u0941\u0913\u0902 \u0915\u094B \u0928 \u0916\u093F\u0932\u093E\u090F\u0901", "\u092F\u0939 \u092C\u094B\u0930\u0940 2\u20133 \u0926\u093F\u0928 \u092E\u0947\u0902 \u0938\u092C\u0938\u0947 \u092A\u0939\u0932\u0947 \u0916\u093F\u0932\u093E\u090F\u0901, \u092F\u093E \u0926\u093E\u0928\u0947 \u0915\u094B \u0927\u0942\u092A \u092E\u0947\u0902 \u092B\u0948\u0932\u093E\u0915\u0930 \u0938\u0941\u0916\u093E \u0932\u0947\u0902\u0964", "\u092F\u0939 \u0926\u093E\u0928\u093E \u092A\u0936\u0941\u0913\u0902 \u0915\u094B \u0928 \u0916\u093F\u0932\u093E\u090F\u0901\u0964 \u0907\u0938\u0947 \u092C\u093E\u0915\u0940 \u092C\u094B\u0930\u093F\u092F\u094B\u0902 \u0938\u0947 \u0905\u0932\u0917 \u0930\u0916\u0947\u0902\u0964", "\u092C\u094B\u0930\u0940", "\u0938\u092E\u092F"],
  bn: ["\u09B9\u09B2\u09C1\u09A6: \u098F\u0987 \u09AC\u09B8\u09CD\u09A4\u09BE \u0986\u0997\u09C7 \u09AC\u09CD\u09AF\u09AC\u09B9\u09BE\u09B0 \u0995\u09B0\u09C1\u09A8", "\u09B2\u09BE\u09B2: \u098F\u0987 \u09AC\u09B8\u09CD\u09A4\u09BE \u0996\u09BE\u0993\u09AF\u09BC\u09BE\u09AC\u09C7\u09A8 \u09A8\u09BE", "\u09E8\u2013\u09E9 \u09A6\u09BF\u09A8\u09C7\u09B0 \u09AE\u09A7\u09CD\u09AF\u09C7 \u098F\u0987 \u09AC\u09B8\u09CD\u09A4\u09BE \u0986\u0997\u09C7 \u0996\u09BE\u0993\u09AF\u09BC\u09BE\u09A8, \u0985\u09A5\u09AC\u09BE \u09B0\u09CB\u09A6\u09C7 \u099B\u09A1\u09BC\u09BF\u09AF\u09BC\u09C7 \u09B6\u09C1\u0995\u09BF\u09AF\u09BC\u09C7 \u09A8\u09BF\u09A8\u0964", "\u098F\u099F\u09BF \u09AA\u09B6\u09C1\u0995\u09C7 \u0996\u09BE\u0993\u09AF\u09BC\u09BE\u09AC\u09C7\u09A8 \u09A8\u09BE\u0964 \u0985\u09A8\u09CD\u09AF \u09AC\u09B8\u09CD\u09A4\u09BE \u09A5\u09C7\u0995\u09C7 \u0986\u09B2\u09BE\u09A6\u09BE \u09B0\u09BE\u0996\u09C1\u09A8\u0964", "\u09AC\u09B8\u09CD\u09A4\u09BE", "\u09B8\u09AE\u09AF\u09BC"],
  mr: ["\u092A\u093F\u0935\u0933\u093E: \u0939\u0947 \u092A\u094B\u0924\u0947 \u0906\u0927\u0940 \u0935\u093E\u092A\u0930\u093E", "\u0932\u093E\u0932: \u0939\u0947 \u092A\u094B\u0924\u0947 \u091C\u0928\u093E\u0935\u0930\u093E\u0902\u0928\u093E \u0926\u0947\u090A \u0928\u0915\u093E", "\u0939\u0947 \u092A\u094B\u0924\u0947 2\u20133 \u0926\u093F\u0935\u0938\u093E\u0902\u0924 \u0906\u0927\u0940 \u0935\u093E\u092A\u0930\u093E, \u0915\u093F\u0902\u0935\u093E \u0916\u093E\u0926\u094D\u092F \u0909\u0928\u094D\u0939\u093E\u0924 \u092A\u0938\u0930\u0935\u0942\u0928 \u0935\u093E\u0933\u0935\u093E.", "\u0939\u0947 \u091C\u0928\u093E\u0935\u0930\u093E\u0902\u0928\u093E \u0916\u093E\u092F\u0932\u093E \u0926\u0947\u090A \u0928\u0915\u093E. \u0907\u0924\u0930 \u092A\u094B\u0924\u094D\u092F\u093E\u0902\u092A\u093E\u0938\u0942\u0928 \u0935\u0947\u0917\u0933\u0947 \u0920\u0947\u0935\u093E.", "\u092A\u094B\u0924\u0947", "\u0935\u0947\u0933"],
  te: ["\u0C2A\u0C38\u0C41\u0C2A\u0C41: \u0C08 \u0C2C\u0C38\u0C4D\u0C24\u0C3E \u0C2E\u0C41\u0C02\u0C26\u0C41 \u0C35\u0C3E\u0C21\u0C02\u0C21\u0C3F", "\u0C0E\u0C30\u0C41\u0C2A\u0C41: \u0C08 \u0C2C\u0C38\u0C4D\u0C24\u0C3E \u0C2E\u0C47\u0C24 \u0C2A\u0C46\u0C1F\u0C4D\u0C1F\u0C15\u0C02\u0C21\u0C3F", "\u0C08 \u0C2C\u0C38\u0C4D\u0C24\u0C3E\u0C28\u0C41 2\u20133 \u0C30\u0C4B\u0C1C\u0C41\u0C32\u0C4D\u0C32\u0C4B \u0C2E\u0C41\u0C02\u0C26\u0C41\u0C17\u0C3E \u0C35\u0C3E\u0C21\u0C02\u0C21\u0C3F, \u0C32\u0C47\u0C26\u0C3E \u0C0E\u0C02\u0C21\u0C32\u0C4B \u0C2A\u0C30\u0C3F\u0C1A\u0C3F \u0C06\u0C30\u0C2C\u0C46\u0C1F\u0C4D\u0C1F\u0C02\u0C21\u0C3F.", "\u0C26\u0C40\u0C28\u0C4D\u0C28\u0C3F \u0C2A\u0C36\u0C41\u0C35\u0C41\u0C32\u0C15\u0C41 \u0C2A\u0C46\u0C1F\u0C4D\u0C1F\u0C15\u0C02\u0C21\u0C3F. \u0C2E\u0C3F\u0C17\u0C24\u0C3E \u0C2C\u0C38\u0C4D\u0C24\u0C3E\u0C32\u0C15\u0C41 \u0C26\u0C42\u0C30\u0C02\u0C17\u0C3E \u0C09\u0C02\u0C1A\u0C02\u0C21\u0C3F.", "\u0C2C\u0C38\u0C4D\u0C24\u0C3E", "\u0C38\u0C2E\u0C2F\u0C02"],
  ta: ["\u0BAE\u0B9E\u0BCD\u0B9A\u0BB3\u0BCD: \u0B87\u0BA8\u0BCD\u0BA4 \u0BAE\u0BC2\u0B9F\u0BCD\u0B9F\u0BC8\u0BAF\u0BC8 \u0BAE\u0BC1\u0BA4\u0BB2\u0BBF\u0BB2\u0BCD \u0BAA\u0BAF\u0BA9\u0BCD\u0BAA\u0B9F\u0BC1\u0BA4\u0BCD\u0BA4\u0BC1\u0B99\u0BCD\u0B95\u0BB3\u0BCD", "\u0B9A\u0BBF\u0BB5\u0BAA\u0BCD\u0BAA\u0BC1: \u0B87\u0BA8\u0BCD\u0BA4 \u0BAE\u0BC2\u0B9F\u0BCD\u0B9F\u0BC8\u0BAF\u0BC8 \u0BAE\u0BBE\u0B9F\u0BC1\u0B95\u0BB3\u0BC1\u0B95\u0BCD\u0B95\u0BC1\u0B95\u0BCD \u0B95\u0BCA\u0B9F\u0BC1\u0B95\u0BCD\u0B95\u0BBE\u0BA4\u0BC0\u0BB0\u0BCD\u0B95\u0BB3\u0BCD", "\u0B87\u0BA8\u0BCD\u0BA4 \u0BAE\u0BC2\u0B9F\u0BCD\u0B9F\u0BC8\u0BAF\u0BC8 2\u20133 \u0BA8\u0BBE\u0B9F\u0BCD\u0B95\u0BB3\u0BC1\u0B95\u0BCD\u0B95\u0BC1\u0BB3\u0BCD \u0BAE\u0BC1\u0BA4\u0BB2\u0BBF\u0BB2\u0BCD \u0B95\u0BCA\u0B9F\u0BC1\u0B99\u0BCD\u0B95\u0BB3\u0BCD, \u0B85\u0BB2\u0BCD\u0BB2\u0BA4\u0BC1 \u0BB5\u0BC6\u0BAF\u0BBF\u0BB2\u0BBF\u0BB2\u0BCD \u0BAA\u0BB0\u0BAA\u0BCD\u0BAA\u0BBF \u0B89\u0BB2\u0BB0\u0BCD\u0BA4\u0BCD\u0BA4\u0BC1\u0B99\u0BCD\u0B95\u0BB3\u0BCD.", "\u0B87\u0BA4\u0BC8 \u0B95\u0BBE\u0BB2\u0BCD\u0BA8\u0B9F\u0BC8\u0B95\u0BB3\u0BC1\u0B95\u0BCD\u0B95\u0BC1\u0B95\u0BCD \u0B95\u0BCA\u0B9F\u0BC1\u0B95\u0BCD\u0B95\u0BBE\u0BA4\u0BC0\u0BB0\u0BCD\u0B95\u0BB3\u0BCD. \u0BAE\u0BB1\u0BCD\u0BB1 \u0BAE\u0BC2\u0B9F\u0BCD\u0B9F\u0BC8\u0B95\u0BB3\u0BBF\u0BB2\u0BBF\u0BB0\u0BC1\u0BA8\u0BCD\u0BA4\u0BC1 \u0BA4\u0BB3\u0BCD\u0BB3\u0BBF \u0BB5\u0BC8\u0BAF\u0BC1\u0B99\u0BCD\u0B95\u0BB3\u0BCD.", "\u0BAE\u0BC2\u0B9F\u0BCD\u0B9F\u0BC8", "\u0BA8\u0BC7\u0BB0\u0BAE\u0BCD"],
  gu: ["\u0AAA\u0AC0\u0AB3\u0ACB: \u0A86 \u0A97\u0AC2\u0AA3\u0AC0 \u0AAA\u0AB9\u0AC7\u0AB2\u0ABE\u0A82 \u0AB5\u0ABE\u0AAA\u0AB0\u0ACB", "\u0AB2\u0ABE\u0AB2: \u0A86 \u0A97\u0AC2\u0AA3\u0AC0 \u0AAA\u0AB6\u0AC1\u0AA8\u0AC7 \u0AA8 \u0A96\u0AB5\u0AA1\u0ABE\u0AB5\u0ACB", "\u0A86 \u0A97\u0AC2\u0AA3\u0AC0 2\u20133 \u0AA6\u0ABF\u0AB5\u0AB8\u0AAE\u0ABE\u0A82 \u0AB8\u0ACC\u0AA5\u0AC0 \u0AAA\u0AB9\u0AC7\u0AB2\u0ABE\u0A82 \u0A96\u0AB5\u0AA1\u0ABE\u0AB5\u0ACB, \u0A85\u0AA5\u0AB5\u0ABE \u0AA6\u0ABE\u0AA3\u0AA8\u0AC7 \u0AA4\u0AA1\u0A95\u0ABE\u0AAE\u0ABE\u0A82 \u0AAA\u0ABE\u0AA5\u0AB0\u0AC0\u0AA8\u0AC7 \u0AB8\u0AC2\u0A95\u0AB5\u0AC0 \u0AB2\u0ACB.", "\u0A86 \u0AA6\u0ABE\u0AA3 \u0AAA\u0AB6\u0AC1\u0A93\u0AA8\u0AC7 \u0AA8 \u0A96\u0AB5\u0AA1\u0ABE\u0AB5\u0ACB. \u0AA4\u0AC7\u0AA8\u0AC7 \u0AAC\u0AC0\u0A9C\u0AC0 \u0A97\u0AC2\u0AA3\u0AC0\u0A93\u0AA5\u0AC0 \u0A85\u0AB2\u0A97 \u0AB0\u0ABE\u0A96\u0ACB.", "\u0A97\u0AC2\u0AA3\u0AC0", "\u0AB8\u0AAE\u0AAF"],
  ur: ["\u067E\u06CC\u0644\u0627: \u06CC\u06C1 \u0628\u0648\u0631\u06CC \u067E\u06C1\u0644\u06D2 \u0627\u0633\u062A\u0639\u0645\u0627\u0644 \u06A9\u0631\u06CC\u06BA", "\u0644\u0627\u0644: \u06CC\u06C1 \u0628\u0648\u0631\u06CC \u062C\u0627\u0646\u0648\u0631\u0648\u06BA \u06A9\u0648 \u0646\u06C1 \u06A9\u06BE\u0644\u0627\u0626\u06CC\u06BA", "\u06CC\u06C1 \u0628\u0648\u0631\u06CC 2\u20133 \u062F\u0646 \u0645\u06CC\u06BA \u0633\u0628 \u0633\u06D2 \u067E\u06C1\u0644\u06D2 \u06A9\u06BE\u0644\u0627\u0626\u06CC\u06BA\u060C \u06CC\u0627 \u062F\u06BE\u0648\u067E \u0645\u06CC\u06BA \u067E\u06BE\u06CC\u0644\u0627 \u06A9\u0631 \u0633\u06A9\u06BE\u0627 \u0644\u06CC\u06BA\u06D4", "\u06CC\u06C1 \u062C\u0627\u0646\u0648\u0631\u0648\u06BA \u06A9\u0648 \u0646\u06C1 \u06A9\u06BE\u0644\u0627\u0626\u06CC\u06BA\u06D4 \u0627\u0633\u06D2 \u062F\u0648\u0633\u0631\u06CC \u0628\u0648\u0631\u06CC\u0648\u06BA \u0633\u06D2 \u0627\u0644\u06AF \u0631\u06A9\u06BE\u06CC\u06BA\u06D4", "\u0628\u0648\u0631\u06CC", "\u0648\u0642\u062A"],
  kn: ["\u0CB9\u0CB3\u0CA6\u0CBF: \u0C88 \u0C9A\u0CC0\u0CB2\u0CB5\u0CA8\u0CCD\u0CA8\u0CC1 \u0CAE\u0CCA\u0CA6\u0CB2\u0CC1 \u0CAC\u0CB3\u0CB8\u0CBF", "\u0C95\u0CC6\u0C82\u0CAA\u0CC1: \u0C88 \u0C9A\u0CC0\u0CB2\u0CA6 \u0CAE\u0CC7\u0CB5\u0CC1 \u0CB9\u0CBE\u0C95\u0CAC\u0CC7\u0CA1\u0CBF", "\u0C88 \u0C9A\u0CC0\u0CB2\u0CB5\u0CA8\u0CCD\u0CA8\u0CC1 2\u20133 \u0CA6\u0CBF\u0CA8\u0C97\u0CB3\u0CB2\u0CCD\u0CB2\u0CBF \u0CAE\u0CCA\u0CA6\u0CB2\u0CC1 \u0CAC\u0CB3\u0CB8\u0CBF, \u0C85\u0CA5\u0CB5\u0CBE \u0CAC\u0CBF\u0CB8\u0CBF\u0CB2\u0CBF\u0CA8\u0CB2\u0CCD\u0CB2\u0CBF \u0CB9\u0CB0\u0CA1\u0CBF \u0C92\u0CA3\u0C97\u0CBF\u0CB8\u0CBF.", "\u0C87\u0CA6\u0CA8\u0CCD\u0CA8\u0CC1 \u0C9C\u0CBE\u0CA8\u0CC1\u0CB5\u0CBE\u0CB0\u0CC1\u0C97\u0CB3\u0CBF\u0C97\u0CC6 \u0CB9\u0CBE\u0C95\u0CAC\u0CC7\u0CA1\u0CBF. \u0CAC\u0CC7\u0CB0\u0CC6 \u0C9A\u0CC0\u0CB2\u0C97\u0CB3\u0CBF\u0C82\u0CA6 \u0CA6\u0CC2\u0CB0 \u0C87\u0CA1\u0CBF.", "\u0C9A\u0CC0\u0CB2", "\u0CB8\u0CAE\u0CAF"],
  or: ["\u0B39\u0B33\u0B26\u0B3F\u0B06: \u0B0F\u0B39\u0B3F \u0B2C\u0B38\u0B4D\u0B24\u0B3E \u0B06\u0B17\u0B47 \u0B2C\u0B4D\u0B5F\u0B2C\u0B39\u0B3E\u0B30 \u0B15\u0B30\u0B28\u0B4D\u0B24\u0B41", "\u0B32\u0B3E\u0B32: \u0B0F\u0B39\u0B3F \u0B2C\u0B38\u0B4D\u0B24\u0B3E \u0B16\u0B41\u0B06\u0B28\u0B4D\u0B24\u0B41 \u0B28\u0B3E\u0B39\u0B3F\u0B01", "\u0B0F\u0B39\u0B3F \u0B2C\u0B38\u0B4D\u0B24\u0B3E 2\u20133 \u0B26\u0B3F\u0B28 \u0B2D\u0B3F\u0B24\u0B30\u0B47 \u0B06\u0B17\u0B47 \u0B16\u0B41\u0B06\u0B28\u0B4D\u0B24\u0B41, \u0B15\u0B3F\u0B2E\u0B4D\u0B2C\u0B3E \u0B16\u0B30\u0B3E\u0B30\u0B47 \u0B2C\u0B3F\u0B1B\u0B3E\u0B07 \u0B36\u0B41\u0B16\u0B3E\u0B28\u0B4D\u0B24\u0B41\u0964", "\u0B0F\u0B39\u0B3E \u0B2A\u0B36\u0B41\u0B19\u0B4D\u0B15\u0B41 \u0B16\u0B41\u0B06\u0B28\u0B4D\u0B24\u0B41 \u0B28\u0B3E\u0B39\u0B3F\u0B01\u0964 \u0B05\u0B28\u0B4D\u0B5F \u0B2C\u0B38\u0B4D\u0B24\u0B3E\u0B20\u0B3E\u0B30\u0B41 \u0B05\u0B32\u0B17\u0B3E \u0B30\u0B16\u0B28\u0B4D\u0B24\u0B41\u0964", "\u0B2C\u0B38\u0B4D\u0B24\u0B3E", "\u0B38\u0B2E\u0B5F"],
  ml: ["\u0D2E\u0D1E\u0D4D\u0D1E: \u0D08 \u0D1A\u0D3E\u0D15\u0D4D\u0D15\u0D4D \u0D06\u0D26\u0D4D\u0D2F\u0D02 \u0D09\u0D2A\u0D2F\u0D4B\u0D17\u0D3F\u0D15\u0D4D\u0D15\u0D41\u0D15", "\u0D1A\u0D41\u0D35\u0D2A\u0D4D\u0D2A\u0D4D: \u0D08 \u0D1A\u0D3E\u0D15\u0D4D\u0D15\u0D3F\u0D32\u0D46 \u0D24\u0D40\u0D31\u0D4D\u0D31 \u0D15\u0D4A\u0D1F\u0D41\u0D15\u0D4D\u0D15\u0D30\u0D41\u0D24\u0D4D", "\u0D08 \u0D1A\u0D3E\u0D15\u0D4D\u0D15\u0D4D 2\u20133 \u0D26\u0D3F\u0D35\u0D38\u0D24\u0D4D\u0D24\u0D3F\u0D28\u0D41\u0D33\u0D4D\u0D33\u0D3F\u0D7D \u0D06\u0D26\u0D4D\u0D2F\u0D02 \u0D15\u0D4A\u0D1F\u0D41\u0D15\u0D4D\u0D15\u0D41\u0D15, \u0D05\u0D32\u0D4D\u0D32\u0D46\u0D19\u0D4D\u0D15\u0D3F\u0D7D \u0D35\u0D46\u0D2F\u0D3F\u0D32\u0D24\u0D4D\u0D24\u0D4D \u0D28\u0D3F\u0D30\u0D24\u0D4D\u0D24\u0D3F \u0D09\u0D23\u0D15\u0D4D\u0D15\u0D41\u0D15.", "\u0D07\u0D24\u0D4D \u0D2E\u0D43\u0D17\u0D19\u0D4D\u0D19\u0D7E\u0D15\u0D4D\u0D15\u0D4D \u0D15\u0D4A\u0D1F\u0D41\u0D15\u0D4D\u0D15\u0D30\u0D41\u0D24\u0D4D. \u0D2E\u0D31\u0D4D\u0D31\u0D41 \u0D1A\u0D3E\u0D15\u0D4D\u0D15\u0D41\u0D15\u0D33\u0D3F\u0D7D \u0D28\u0D3F\u0D28\u0D4D\u0D28\u0D4D \u0D2E\u0D3E\u0D31\u0D4D\u0D31\u0D3F \u0D35\u0D2F\u0D4D\u0D15\u0D4D\u0D15\u0D41\u0D15.", "\u0D1A\u0D3E\u0D15\u0D4D\u0D15\u0D4D", "\u0D38\u0D2E\u0D2F\u0D02"],
  pa: ["\u0A2A\u0A40\u0A32\u0A3E: \u0A07\u0A39 \u0A2C\u0A4B\u0A30\u0A40 \u0A2A\u0A39\u0A3F\u0A32\u0A3E\u0A02 \u0A35\u0A30\u0A24\u0A4B", "\u0A32\u0A3E\u0A32: \u0A07\u0A39 \u0A2C\u0A4B\u0A30\u0A40 \u0A2A\u0A38\u0A3C\u0A42\u0A06\u0A02 \u0A28\u0A42\u0A70 \u0A28\u0A3E \u0A16\u0A41\u0A06\u0A13", "\u0A07\u0A39 \u0A2C\u0A4B\u0A30\u0A40 2\u20133 \u0A26\u0A3F\u0A28\u0A3E\u0A02 \u0A35\u0A3F\u0A71\u0A1A \u0A38\u0A2D \u0A24\u0A4B\u0A02 \u0A2A\u0A39\u0A3F\u0A32\u0A3E\u0A02 \u0A16\u0A41\u0A06\u0A13, \u0A1C\u0A3E\u0A02 \u0A27\u0A41\u0A71\u0A2A \u0A35\u0A3F\u0A71\u0A1A \u0A16\u0A3F\u0A32\u0A3E\u0A30 \u0A15\u0A47 \u0A38\u0A41\u0A15\u0A3E \u0A32\u0A13\u0964", "\u0A07\u0A39 \u0A2A\u0A38\u0A3C\u0A42\u0A06\u0A02 \u0A28\u0A42\u0A70 \u0A28\u0A3E \u0A16\u0A41\u0A06\u0A13\u0964 \u0A07\u0A38\u0A28\u0A42\u0A70 \u0A2C\u0A3E\u0A15\u0A40 \u0A2C\u0A4B\u0A30\u0A40\u0A06\u0A02 \u0A24\u0A4B\u0A02 \u0A35\u0A71\u0A16 \u0A30\u0A71\u0A16\u0A4B\u0964", "\u0A2C\u0A4B\u0A30\u0A40", "\u0A38\u0A2E\u0A3E\u0A02"],
  as: ["\u09B9\u09BE\u09B2\u09A7\u09C0\u09AF\u09BC\u09BE: \u098F\u0987 \u09AC\u09B8\u09CD\u09A4\u09BE \u0986\u0997\u09A4\u09C7 \u09AC\u09CD\u09AF\u09F1\u09B9\u09BE\u09F0 \u0995\u09F0\u0995", "\u09F0\u0999\u09BE: \u098F\u0987 \u09AC\u09B8\u09CD\u09A4\u09BE \u09A8\u09C1\u0996\u09C1\u09F1\u09BE\u09AC", "\u098F\u0987 \u09AC\u09B8\u09CD\u09A4\u09BE 2\u20133 \u09A6\u09BF\u09A8\u09F0 \u09AD\u09BF\u09A4\u09F0\u09A4 \u0986\u0997\u09A4\u09C7 \u0996\u09C1\u09F1\u09BE\u0993\u0995, \u09A8\u09BE\u0987\u09AC\u09BE \u09F0'\u09A6\u09A4 \u09AE\u09C7\u09B2\u09BF \u09B6\u09C1\u0995\u09C1\u09F1\u09BE\u0987 \u09B2\u0993\u0995\u0964", "\u098F\u0987\u099F\u09CB \u09AA\u09B6\u09C1\u0995 \u09A8\u09C1\u0996\u09C1\u09F1\u09BE\u09AC\u0964 \u0986\u09A8 \u09AC\u09B8\u09CD\u09A4\u09BE\u09F0 \u09AA\u09F0\u09BE \u0986\u0981\u09A4\u09F0\u09BE\u0987 \u09F0\u09BE\u0996\u0995\u0964", "\u09AC\u09B8\u09CD\u09A4\u09BE", "\u09B8\u09AE\u09AF\u09BC"]
};
function words(lang) {
  const w = S[lang] || S.en;
  return { title: { 2: w[0], 3: w[1] }, advice: { 2: w[2], 3: w[3] }, sack: w[4], time: w[5] };
}

// netlify/functions-src/pdf.mjs
var MAP = { "\u2013": "-", "\u2014": "-", "\u2082": "2", "\xB0": "\xB0", "\u2019": "'", "\xB7": "\xB7", "\u2192": "->", "\u20B9": "Rs " };
var latin = (s) => {
  const t = String(s ?? "").replace(/[–—₂°’·→₹]/g, (c) => MAP[c]);
  return /[^\x20-\xFF]/.test(t) ? t.replace(/[^\x20-\xFF]+/g, "").trim() || "[see web log]" : t;
};
var q = (s) => latin(s).replace(/[\\()]/g, (c) => "\\" + c);
function makePdf({ title, lines }) {
  const pages = [[]];
  let y = 800;
  const put = (x, yy, size, text, bold, rgb = "0.14 0.11 0.06") => pages.at(-1).push(`${rgb} rg BT /F${bold ? 2 : 1} ${size} Tf ${x} ${yy} Td (${q(text)}) Tj ET`);
  const need = (h) => {
    if (y - h < 50) {
      pages.push([]);
      y = 800;
    }
  };
  put(40, y, 18, title, true, "0.75 0.38 0.02");
  y -= 26;
  for (const l of lines) {
    if (l.h) {
      need(40);
      y -= 10;
      put(40, y, 13, l.h, true);
      y -= 17;
      continue;
    }
    if (l.cells) {
      need(14);
      let x = 40;
      l.cells.forEach((c, i) => {
        put(x, y, 8.5, String(c ?? "").slice(0, 70), l.bold);
        x += l.w[i];
      });
      y -= 13;
      continue;
    }
    for (let s = latin(l.t), cut; s.length; s = s.slice(cut).trim()) {
      cut = s.length <= 98 ? s.length : Math.max(40, s.lastIndexOf(" ", 98));
      need(14);
      put(40, y, 10, s.slice(0, cut));
      y -= 14;
    }
  }
  pages.forEach((p, i) => {
    pages[i] = p.concat(`0.4 g BT /F1 8 Tf 40 28 Td (FeedGuard by KhetLabs \xB7 page ${i + 1} of ${pages.length} \xB7 early warning, not a lab aflatoxin test) Tj ET`);
  });
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => 5 + 2 * i + " 0 R").join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"
  ];
  pages.forEach((p, i) => {
    const s = p.join("\n");
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + 2 * i} 0 R >>`, `<< /Length ${s.length} >>
stream
${s}
endstream`);
  });
  let out = "%PDF-1.4\n";
  const off = [];
  objs.forEach((o, i) => {
    off.push(out.length);
    out += `${i + 1} 0 obj
${o}
endobj
`;
  });
  const xr = out.length;
  out += `xref
0 ${objs.length + 1}
0000000000 65535 f 
` + off.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("") + `trailer
<< /Size ${objs.length + 1} /Root 1 0 R >>
startxref
${xr}
%%EOF`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0) & 255);
}

// netlify/functions-src/core.mjs
var VERSION = "1.1.0";
var SITE = "https://feedguard-khetlabs.netlify.app";
var CODE_TTL = 10 * 60 * 1e3;
var SESSION_TTL = 60 * 24 * 3600 * 1e3;
var ADMIN_TTL = 12 * 3600 * 1e3;
var PAIR_SLOTS_DEFAULT = 2;
var MAX_ROWS = 2e3;
var DEFAULT_CONFIG = { read_interval_s: 900, sync_interval_s: 14400, ...RISK_DEFAULT, buzz_repeat_h: 6, bat_low_pct: 15, led: true, buzzer: true };
var CONFIG_RANGE = {
  read_interval_s: [60, 3600],
  sync_interval_s: [900, 86400],
  learn_h: [1, 96],
  amber_rise_ppm: [50, 5e3],
  red_rise_ppm: [100, 2e4],
  amber_rate_pph: [5, 2e3],
  amber_abs_ppm: [500, 2e4],
  red_abs_ppm: [800, 4e4],
  damp_rh: [40, 99],
  damp_temp_c: [0, 50],
  damp_h: [0, 48],
  red_sustain_h: [2, 240],
  clear_h: [0, 48],
  confirm: [1, 8],
  buzz_repeat_h: [1, 48],
  bat_low_pct: [5, 50]
};
var env = (k) => (globalThis.Netlify ? Netlify.env.get(k) : process.env[k]) || "";
var db = () => getStore({ name: "feedguard", consistency: "strong" });
var json = (status, body, extra = {}) => new Response(JSON.stringify(body), {
  status,
  headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...extra
  }
});
var now = () => Date.now();
var isEmail = (e) => /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 254;
var clean = (s, n = 200) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
var esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function rand(bytes = 24) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}
async function sha256(s) {
  const d = typeof s === "string" ? new TextEncoder().encode(s) : s;
  const h = await crypto.subtle.digest("SHA-256", d);
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}
function cmpVer(a, b) {
  const pa = String(a || "0").split(".").map((n) => parseInt(n) || 0);
  const pb = String(b || "0").split(".").map((n) => parseInt(n) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  }
  return 0;
}
var get = (k) => db().get(k, { type: "json" });
var set = (k, v) => db().setJSON(k, v);
var del = (k) => db().delete(k);
async function list(prefix) {
  const { blobs } = await db().list({ prefix });
  return blobs.map((b) => b.key);
}
async function pepper() {
  let p = await get("sys/pepper");
  if (!p) {
    p = { v: rand(32) };
    await set("sys/pepper", p);
  }
  return p.v;
}
async function audit(who, action, detail = "") {
  const t = now();
  await set(`audit/${t}-${rand(3)}`, { t, who, action, detail: clean(detail, 300) });
}
var dayKey = (t) => new Date(t * 1e3).toISOString().slice(0, 10).replace(/-/g, "");
var MailError = class extends Error {
  constructor(msg, code) {
    super(msg);
    this.code = code;
  }
};
var MAIL_BRAND = { name: "FeedGuard", accent: "#166534", site: "https://feedguard-khetlabs.netlify.app", tagline: "Early mould warning for stored cattle feed" };
var MAIL = { page: "#f4f9f5", card: "#ffffff", line: "#e2ece5", ink: "#122019", text: "#38473f", muted: "#56675d", soft: "#f6faf7" };
function mailButton(href, label, kind = "primary") {
  const p = kind === "primary";
  return `<a href="${esc(href)}" style="display:inline-block;background:${p ? MAIL_BRAND.accent : "#ffffff"};color:${p ? "#ffffff" : MAIL.ink};border:1px solid ${p ? MAIL_BRAND.accent : MAIL.line};padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px">${esc(label)}</a>`;
}
var mailQuote = (html) => `<div style="white-space:pre-wrap;background:${MAIL.soft};border:1px solid ${MAIL.line};border-left:3px solid ${MAIL_BRAND.accent};padding:12px 14px;border-radius:6px;margin:12px 0;color:${MAIL.text}">${html}</div>`;
function mailShell(title, bodyHtml) {
  const B = MAIL_BRAND, F2 = "Inter,Segoe UI,Helvetica,Arial,sans-serif";
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><style>a{color:${B.accent}}</style></head>
<body style="margin:0;padding:0;background:${MAIL.page};font-family:${F2};-webkit-text-size-adjust:100%">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${MAIL.page}"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background:${MAIL.card};border:1px solid ${MAIL.line};border-radius:10px;border-top:4px solid ${B.accent}">
<tr><td style="padding:22px 28px 18px;border-bottom:1px solid ${MAIL.line}"><a href="${B.site}" style="text-decoration:none"><img src="${B.site}/assets/email-logo.png" width="150" alt="${B.name}" style="display:block;border:0;outline:none;width:150px;height:auto;max-width:150px;font-family:${F2};font-size:18px;font-weight:700;color:${B.accent}"></a></td></tr>
<tr><td style="padding:26px 28px 28px;color:${MAIL.text};font-size:15px;line-height:1.6">
<h1 style="font-size:19px;line-height:1.3;font-weight:600;color:${MAIL.ink};margin:0 0 14px">${esc(title)}</h1>${bodyHtml}</td></tr>
</table>
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px"><tr><td style="padding:18px 28px;color:${MAIL.muted};font-size:12px;line-height:1.6">
<b style="color:${MAIL.text}">${B.name}</b> \xB7 ${B.tagline}<br>
KhetLabs \xB7 Anand Niketan Satellite, Ahmedabad, India \xB7 <a href="${B.site}" style="color:${MAIL.muted}">${B.site.replace("https://", "")}</a><br>
You received this because this address was used with ${B.name}.</td></tr></table>
</td></tr></table></body></html>`;
}
async function sendMail({ to, subject, html, text, replyTo }) {
  const key = env("BREVO_API_KEY"), from = env("BREVO_SENDER_EMAIL");
  if (!key || !from) throw new MailError("Email is not configured on the server (BREVO_API_KEY / BREVO_SENDER_EMAIL).", "NO_MAILER");
  const body = {
    sender: { name: "FeedGuard", email: from },
    to: (Array.isArray(to) ? to : [to]).map((e) => ({ email: e })),
    subject,
    htmlContent: html,
    textContent: text || subject
  };
  if (replyTo) body.replyTo = { email: replyTo };
  const r = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body)
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) {
    let why = out.message || "HTTP " + r.status;
    if (/ip/i.test(why) && /unrecogni|author/i.test(why))
      why += " \u2014 in Brevo, open Security \u2192 Authorised IPs and turn the restriction off (Netlify's servers have no fixed IP).";
    if (/sender/i.test(why)) why += " \u2014 verify the sender address in Brevo \u2192 Senders.";
    throw new MailError(why, "BREVO_" + r.status);
  }
  await set(`mail/${now()}-${rand(3)}`, { t: now(), to: body.to.map((x) => x.email), subject: subject.replace(/\b\d{6}\b/g, "\xB7\xB7\xB7\xB7\xB7\xB7"), id: out.messageId || null });
  return out.messageId || true;
}
function bearer(req) {
  const h = req.headers.get("authorization") || "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : "";
}
async function sessionFor(req, kind = "user") {
  const tok = bearer(req);
  if (!tok || tok.length < 20) return null;
  const s = await get("sess/" + await sha256(tok));
  if (!s || s.kind !== kind || s.expires < now()) return null;
  const acct = await get("acct/" + s.email);
  if (!acct || acct.revoked) return null;
  return { ...s, acct, tokHash: await sha256(tok) };
}
var fixedAdmins = () => env("FEEDGUARD_ADMIN_EMAILS").toLowerCase().split(/[,;\s]+/).filter(isEmail);
async function isAdmin(email) {
  const owner = env("FEEDGUARD_SUPPORT_EMAIL").toLowerCase();
  if (owner && email === owner) return "owner";
  if (fixedAdmins().includes(email)) return "admin";
  const admins = await get("sys/admins") || [];
  const a = admins.find((x) => x.email === email);
  return a ? a.role || "admin" : null;
}
async function authRequest(body, req, forAdmin) {
  const email = clean(body.email, 254).toLowerCase();
  if (!isEmail(email)) return json(400, { error: "Enter a valid email address." });
  if (forAdmin && !await isAdmin(email))
    return json(403, { error: "This address is not an administrator." });
  const acct = await get("acct/" + email);
  if (acct && acct.revoked) return json(403, { error: "This account has been suspended. Contact support." });
  const rlKey = "rl/" + email, t = now();
  const hits = (await get(rlKey) || []).filter((x) => t - x < 10 * 60 * 1e3);
  if (hits.length >= 4) return json(429, { error: "Too many codes requested. Wait a few minutes and try again." });
  await set(rlKey, [...hits, t]);
  const code = String(1e5 + crypto.getRandomValues(new Uint32Array(1))[0] % 9e5);
  await set(
    "code/" + (forAdmin ? "admin/" : "") + email,
    { hash: await sha256(code + ":" + email + ":" + await pepper()), expires: t + CODE_TTL, tries: 0 }
  );
  const first = (acct && acct.name ? acct.name.split(" ")[0] : "") || "";
  const html = mailShell(forAdmin ? "Your admin sign-in code" : "Your FeedGuard sign-in code", `
<p>${first ? "Hi " + esc(first) + "," : "Hello,"}</p>
<p>Use this code to sign in${forAdmin ? " to the FeedGuard admin portal" : ""}:</p>
<p style="font:600 30px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:8px;color:${MAIL_BRAND.accent};background:#f6faf7;border:1px solid #e2ece5;border-radius:8px;padding:14px 0;text-align:center;margin:18px 0">${code}</p>
<p>It works once and expires in 10 minutes. If you did not ask for it, you can ignore this email.</p>`);
  try {
    await sendMail({
      to: email,
      subject: `${code} is your FeedGuard ${forAdmin ? "admin " : ""}code`,
      html,
      text: `Your FeedGuard code is ${code}. It expires in 10 minutes.`
    });
  } catch (e) {
    await del("code/" + (forAdmin ? "admin/" : "") + email);
    return json(e.code === "NO_MAILER" ? 503 : 502, { error: "We could not send the email: " + e.message });
  }
  return json(200, { ok: true, isNew: !acct, sentTo: email });
}
async function authVerify(body, req, forAdmin) {
  const email = clean(body.email, 254).toLowerCase();
  const code = clean(body.code, 10).replace(/\D/g, "");
  const key = "code/" + (forAdmin ? "admin/" : "") + email;
  const rec = await get(key);
  if (!rec || rec.expires < now()) return json(400, { error: "This code has expired. Ask for a new one." });
  if (rec.tries >= 5) {
    await del(key);
    return json(429, { error: "Too many wrong tries. Ask for a new code." });
  }
  if (rec.hash !== await sha256(code + ":" + email + ":" + await pepper())) {
    await set(key, { ...rec, tries: rec.tries + 1 });
    return json(400, { error: "That code is not right. Check the latest email." });
  }
  await del(key);
  const t = now();
  let acct = await get("acct/" + email);
  const isNew = !acct;
  if (!acct) acct = {
    email,
    name: "",
    org: "",
    role: body.role === "dairy" ? "dairy" : "farmer",
    phone: "",
    village: "",
    created: t,
    sign_ins: 0,
    kits: [],
    push: [],
    map_opt_in: false,
    settings: { alert_email: true, push: true, lang: LANGS.includes(body.lang) ? body.lang : "en", quiet: { on: false, from: "22:00", to: "06:00" } }
  };
  if (acct.revoked) return json(403, { error: "This account has been suspended." });
  const profile = body.profile || {};
  for (const f of ["name", "org", "role", "phone"]) if (profile[f]) acct[f] = clean(profile[f], 120);
  acct.sign_ins = (acct.sign_ins || 0) + 1;
  acct.last_seen = t;
  acct.last_client = clean(body.client || req.headers.get("x-fg-client") || "web", 40);
  await set("acct/" + email, acct);
  const token = rand(32);
  const kind = forAdmin ? "admin" : "user";
  await set(
    "sess/" + await sha256(token),
    {
      email,
      kind,
      issued: t,
      expires: t + (forAdmin ? ADMIN_TTL : SESSION_TTL),
      client: acct.last_client,
      ua: clean(req.headers.get("user-agent"), 160)
    }
  );
  if (forAdmin) await audit(email, "admin sign-in");
  if (isNew && !forAdmin) {
    try {
      await sendMail({
        to: email,
        subject: "Welcome to FeedGuard",
        html: mailShell("Welcome to FeedGuard", `<p>Your account is ready.</p>
<p><b>Next steps</b></p><ol>
<li>Use the FeedGuard app (<a href="https://feedguard-khetlabs.netlify.app/download/">download</a>) and enter the activation code printed inside your kit box (Settings \u2192 Enter kit code).</li>
<li>Hold the button on each probe for 2 seconds and pair it from the app.</li>
<li>Push the probe into a feed sack, and add that sack in the app. It learns the sack for 24 hours, then the light turns green.</li></ol>
<p>Questions? Reply to this email or use <a href="https://feedguard-khetlabs.netlify.app/support/">Support</a>.</p>`),
        replyTo: env("FEEDGUARD_SUPPORT_EMAIL") || void 0
      });
    } catch {
    }
  }
  return json(200, {
    ok: true,
    session: token,
    isNew,
    account: publicAcct(acct),
    admin: forAdmin ? await isAdmin(email) : void 0
  });
}
function publicAcct(a) {
  return {
    email: a.email,
    name: a.name || "",
    org: a.org || "",
    role: a.role || "farmer",
    phone: a.phone || "",
    created: a.created,
    kits: a.kits || [],
    settings: a.settings || {},
    sign_ins: a.sign_ins || 0,
    village: a.village || "",
    geo: a.geo || null,
    map_opt_in: !!a.map_opt_in,
    phones: (a.push || []).length
  };
}
var FEEDS = ["pellets", "cottonseed_cake", "maize", "groundnut_cake", "mixed", "chaff", "other"];
var ACTIONS = { used: "used", discarded: "discarded", dried: null, moved: null, note: null };
var VIRTUAL = (id) => id.startsWith("f00d");
var MAX_VIRTUAL = 4;
var own = async (email) => (await sha256("own:" + email)).slice(0, 24);
var cfgOf = (d) => ({ ...DEFAULT_CONFIG, ...d && d.config || {} });
async function all(prefix) {
  return (await Promise.all((await list(prefix)).map(get))).filter(Boolean);
}
async function kitSlots(acct) {
  let slots = 0;
  for (const k of acct.kits || []) {
    const kit = await get("kit/" + k);
    if (kit && !kit.revoked) slots += kit.slots || PAIR_SLOTS_DEFAULT;
  }
  return slots;
}
async function devicesOf(email) {
  const ids = (await list(`devidx/${await own(email)}/`)).map((k) => k.split("/").pop());
  return (await Promise.all(ids.map((i) => get("dev/" + i)))).filter((d) => d && d.owner === email);
}
var offlineAfter = (d) => (2 * cfgOf(d).sync_interval_s + 3600) * 1e3;
function publicDev(d) {
  const online = !!d.last_seen && now() - d.last_seen < offlineAfter(d);
  return {
    id: d.id,
    name: d.name,
    fw: d.fw || "",
    hw: d.hw || "",
    battery: d.battery ?? null,
    virtual: VIRTUAL(d.id),
    last_seen: d.last_seen || null,
    online,
    offline_since: d.last_seen && !online ? d.last_seen : null,
    rssi: d.rssi ?? null,
    paired_at: d.paired_at,
    config: cfgOf(d),
    cfg_ver: d.cfg_ver || 1,
    rows: d.rows || 0,
    last: d.last || null,
    fw_pending: d.fw_pending || null,
    last_via: d.last_via || null,
    channel: d.channel || "stable",
    sack: d.sack || null,
    newsack_pending: !!d.newsack,
    low_battery: d.battery != null && d.battery <= cfgOf(d).bat_low_pct
  };
}
async function pairDevice(me, { id, token_hash, name, fw, hw }) {
  const email = me.email, mine = await devicesOf(email);
  let dev = await get("dev/" + id);
  if (dev && dev.owner && dev.owner !== email) return json(409, { error: "This probe belongs to another account. Ask its owner to remove it first." });
  if (!dev || !dev.owner) {
    if (VIRTUAL(id)) {
      if (mine.filter((d) => VIRTUAL(d.id)).length >= MAX_VIRTUAL) return json(403, { error: `Up to ${MAX_VIRTUAL} simulated probes. Remove one first.` });
    } else {
      const slots = await kitSlots(me);
      if (!slots) return json(403, { error: "Activate your kit first (Settings \u2192 Activate kit).", needs_activation: true });
      if (mine.filter((d) => !VIRTUAL(d.id)).length >= slots) return json(403, { error: `Your kit allows ${slots} probes. Remove one first.` });
    }
  }
  dev = {
    ...dev || {},
    id,
    owner: email,
    name: clean(name, 40) || dev?.name || "Probe " + id.slice(-4).toUpperCase(),
    token_hash,
    paired_at: now(),
    fw: clean(fw, 20) || dev?.fw || "",
    hw: clean(hw, 20) || "fg-c3",
    config: dev?.config || {},
    cfg_ver: dev?.cfg_ver || 1
  };
  await set("dev/" + id, dev);
  await set(`devidx/${await own(email)}/${id}`, { t: now() });
  await audit(email, "probe paired", id);
  return json(200, { ok: true, device: publicDev(dev) });
}
async function dropDevice(dev) {
  if (dev.sack) await unassign(dev);
  if (dev.owner) await del(`devidx/${await own(dev.owner)}/${dev.id}`);
  dev.owner = null;
  dev.token_hash = null;
  dev.newsack = null;
  await set("dev/" + dev.id, dev);
}
function cleanRow(r) {
  if (!Array.isArray(r) || r.length < 4) return null;
  const num = (v, lo, hi, d) => v == null || v === "" || !isFinite(+v) || +v < lo || +v > hi ? null : +(+v).toFixed(d);
  const t = Math.round(+r[0]);
  if (!(t > 16e8 && t < now() / 1e3 + 3600)) return null;
  return [t, num(r[1], 1, 4e4, 0), num(r[2], 0, 100, 1), num(r[3], -40, 85, 1), num(r[4], 0, 100, 0), Math.min(3, Math.max(0, r[5] | 0)), (r[6] | 0) & 127];
}
async function storeRows(dev, rows) {
  const byDay = {}, fresh = [];
  for (const raw of rows) {
    const r = cleanRow(raw);
    if (r) (byDay[dayKey(r[0])] ||= []).push(r);
  }
  for (const [day, l] of Object.entries(byDay)) {
    const key = `rd/${dev.id}/${day}`, cur2 = await get(key) || [], seen = new Set(cur2.map((r) => r[0]));
    const add = l.filter((r) => !seen.has(r[0]) && seen.add(r[0]));
    if (!add.length) continue;
    fresh.push(...add);
    await set(key, cur2.concat(add).sort((a, b) => a[0] - b[0]));
  }
  return fresh.sort((a, b) => a[0] - b[0]);
}
async function readRows(id, from, to) {
  const days = [];
  for (let d = Math.floor(from / 86400) * 86400; d <= to && days.length < 400; d += 86400) days.push(dayKey(d));
  const got = [];
  for (let i = 0; i < days.length; i += 20) got.push(...await Promise.all(days.slice(i, i + 20).map((d) => get(`rd/${id}/${d}`))));
  return got.flatMap((x) => x || []).filter((r) => r[0] >= from && r[0] <= to);
}
async function sackRows(s, from = 0, to = 4e9) {
  const out = [];
  for (const p of s.probes || []) {
    const a = Math.max(from, p.from), b = Math.min(to, p.to || Math.floor(now() / 1e3) + 3600);
    if (b > a) out.push(...await readRows(p.dev, a, b));
  }
  return out.sort((a, b) => a[0] - b[0]);
}
var sackKey = async (email, id) => `sack/${await own(email)}/${id}`;
var getSack = async (email, id) => /^[0-9a-z]{6,24}$/.test(id || "") ? get(await sackKey(email, id)) : null;
var putSack = async (s) => set(await sackKey(s.owner, s.id), s);
var sacksOf = async (email) => all(`sack/${await own(email)}/`);
async function logAct(sackId, entry) {
  const k = "act/" + sackId, a = await get(k) || [];
  a.push({ t: Math.floor(now() / 1e3), ...entry });
  await set(k, a.slice(-1e3));
}
function sackFields(b, s = {}) {
  const date = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || "") ? v : "";
  const o = { ...s };
  if (b.name != null) o.name = clean(b.name, 40);
  if (b.feed != null) o.feed = FEEDS.includes(b.feed) ? b.feed : "other";
  for (const [f, n] of [["supplier", 60], ["batch", 40], ["place", 40], ["farm", 60], ["village", 60]]) if (b[f] != null) o[f] = clean(b[f], n);
  for (const f of ["bought", "opened"]) if (b[f] != null) o[f] = date(b[f]);
  if (b.kg != null) o.kg = Math.min(2e3, Math.max(0, Math.round(+b.kg || 0)));
  return o;
}
async function newSack(me, b) {
  const n = (await sacksOf(me.email)).length + 1;
  const s = {
    id: now().toString(36) + rand(3),
    owner: me.email,
    status: "open",
    created: now(),
    probes: [],
    state: 0,
    state_since: Math.floor(now() / 1e3),
    notified: 0,
    ...sackFields({ name: "", feed: "other", supplier: "", batch: "", place: "", bought: "", opened: "", kg: 50, farm: me.org || "", village: me.village || "", ...b })
  };
  if (!s.name) s.name = "Sack " + n;
  await putSack(s);
  await logAct(s.id, { kind: "created", by: me.email });
  return s;
}
function publicSack(s, dev) {
  const c = cfgOf(dev), live = s.status === "open";
  return {
    id: s.id,
    name: s.name,
    feed: s.feed,
    supplier: s.supplier,
    batch: s.batch,
    bought: s.bought,
    opened: s.opened,
    place: s.place,
    kg: s.kg,
    farm: s.farm,
    village: s.village,
    status: s.status,
    closed: s.closed || null,
    reason: s.reason || "",
    created: s.created,
    state: dev || s.probed ? s.state : null,
    state_since: s.state_since,
    why: s.risk?.why || 0,
    rise: Math.round(s.risk?.rise || 0),
    rate: +(s.risk?.rate || 0).toFixed(1),
    last: s.last || null,
    learn_until: s.state === 0 && s.risk?.start_t ? s.risk.start_t + c.learn_h * 3600 : null,
    device: dev && live ? { id: dev.id, name: dev.name, battery: dev.battery ?? null, online: publicDev(dev).online, last_seen: dev.last_seen || null, offline_since: publicDev(dev).offline_since } : null
  };
}
function queueSort(a, b) {
  const st = (s) => s.state == null ? -1 : s.state, age = (s) => Date.parse(s.opened || s.bought || "") || s.created;
  return st(b) - st(a) || b.rate - a.rate || age(a) - age(b);
}
async function unassign(dev, at = Math.floor(now() / 1e3)) {
  const s = dev.sack && await getSack(dev.owner, dev.sack);
  if (s) {
    const p = (s.probes || []).find((x) => x.dev === dev.id && !x.to);
    if (p) p.to = at;
    await putSack(s);
  }
  if (dev.sack) dev.free_since = at;
  dev.sack = null;
}
async function assign(dev, s, { at = Math.floor(now() / 1e3), fromProbe = false, by = "" } = {}) {
  if (dev.sack === s.id && !fromProbe) return;
  await unassign(dev, at - 1);
  for (const p of s.probes || []) if (!p.to) {
    p.to = at - 1;
    const d = await get("dev/" + p.dev);
    if (d && d.sack === s.id) {
      d.sack = null;
      await set("dev/" + d.id, d);
    }
  }
  s.probes = [...s.probes || [], { dev: dev.id, from: at, to: null }].slice(-50);
  s.risk = riskNew(at);
  s.state = 0;
  s.state_since = at;
  s.notified = 0;
  s.probed = true;
  dev.sack = s.id;
  if (!fromProbe) dev.newsack = at;
  await putSack(s);
  await set("dev/" + dev.id, dev);
  await logAct(s.id, { kind: "probe", dev: dev.id, name: dev.name, by });
}
async function takeRows(dev, body, via, max) {
  const me = await get("acct/" + dev.owner);
  const fresh = await storeRows(dev, Array.isArray(body.rows) ? body.rows.slice(0, max) : []);
  dev.last_seen = now();
  dev.last_via = via;
  dev.rows = (dev.rows || 0) + fresh.length;
  if (body.fw) dev.fw = clean(body.fw, 20);
  if (body.hw) dev.hw = clean(body.hw, 20);
  const lastRow = fresh.at(-1);
  if (lastRow && (!dev.last || lastRow[0] > dev.last[0])) dev.last = lastRow;
  const bat = body.bat != null && isFinite(+body.bat) ? Math.min(100, Math.max(0, Math.round(+body.bat))) : null;
  if (bat != null) dev.battery = bat;
  else if (dev.last?.[4] != null) dev.battery = dev.last[4];
  if (dev.fw_pending && dev.fw === dev.fw_pending.version) {
    dev.fw_pending = null;
    dev.fw_updated = now();
  }
  let alerts = 0;
  for (const nr of fresh.filter((r) => r[6] & F.NEWSACK)) {
    if (dev.newsack && nr[0] >= dev.newsack - 300) {
      dev.newsack = null;
      continue;
    }
    const cur2 = dev.sack && await getSack(dev.owner, dev.sack), p = cur2?.probes?.find((x) => x.dev === dev.id && !x.to);
    if (p && !cur2.last && nr[0] < p.from && nr[0] > (dev.free_since || 0)) {
      p.from = nr[0];
      cur2.risk = riskNew(nr[0]);
      cur2.state_since = nr[0];
      dev.newsack = null;
      await putSack(cur2);
      continue;
    }
    if (p && nr[0] < p.from + 1800) continue;
    const s2 = await newSack(me, { name: "" });
    await assign(dev, s2, { at: nr[0], fromProbe: true, by: "probe button" });
  }
  const s = dev.sack && await getSack(dev.owner, dev.sack);
  if (s && fresh.length) alerts = await recompute(me, dev, s, fresh);
  await set("dev/" + dev.id, dev);
  return { accepted: fresh.length, alerts, sack: s };
}
async function recompute(me, dev, s, fresh) {
  const p = s.probes.find((x) => x.dev === dev.id && !x.to);
  if (!p) return 0;
  const c = cfgOf(dev);
  let rows = fresh.filter((r) => r[0] >= p.from - 60);
  if (!rows.length) return 0;
  const late = s.risk?.last_t && rows[0][0] <= s.risk.last_t;
  let risk = s.risk?.med ? s.risk : riskNew(p.from);
  if (late) {
    rows = await readRows(dev.id, p.from, 4e9);
    risk = riskNew(p.from);
  }
  const changes = [];
  let prev = risk.state;
  for (const r of rows) {
    const st = riskStep(risk, c, r);
    if (st !== prev) {
      changes.push({ t: r[0], kind: "state", from: prev, state: st, why: risk.why, co2: r[1] });
      prev = st;
    }
  }
  s.risk = risk;
  const before = s.state;
  s.state = risk.state;
  if (late) {
    const k = "act/" + s.id, keep = (await get(k) || []).filter((a) => a.kind !== "state" || a.t < p.from);
    await set(k, keep.concat(changes).sort((a, b) => a.t - b.t));
  } else for (const ch of changes) await logAct(s.id, ch);
  if (changes.length) s.state_since = changes.at(-1).t;
  else if (before !== s.state) s.state_since = rows.at(-1)[0];
  const l = rows.filter((r) => r[1] != null).at(-1);
  if (l && (!s.last || l[0] >= s.last[0])) s.last = l;
  if (s.state < 2) s.notified = 0;
  let n = 0;
  if (s.state >= 2 && s.state > (s.notified || 0)) {
    n = 1;
    await raiseAlert(me, s, dev);
  }
  await putSack(s);
  if (before !== s.state) await del("sys/map");
  return n;
}
var istMinutes = (t = now()) => Math.floor((t / 6e4 + 330) % 1440);
function quietNow(st) {
  const q2 = st?.quiet;
  if (!q2?.on) return false;
  const m = (v) => {
    const [h, mi] = String(v).split(":").map(Number);
    return h * 60 + (mi || 0);
  }, a = m(q2.from), b = m(q2.to), n = istMinutes();
  return a === b ? false : a < b ? n >= a && n < b : n >= a || n < b;
}
function shareText(s, lang) {
  const w = words(lang), st = Math.max(2, s.state), when = new Date((s.last?.[0] || now() / 1e3) * 1e3).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return `${st === 3 ? "\u{1F534}" : "\u{1F7E0}"} FeedGuard: ${w.title[st]}
${w.sack}: ${s.name}${s.place ? " (" + s.place + ")" : ""}
${w.advice[st]}
${w.time}: ${when}`;
}
async function raiseAlert(me, s, dev) {
  const level = s.state === 3 ? "red" : "amber", st = me.settings || {}, lang = st.lang || "en", w = words(lang);
  const quiet = level === "amber" && quietNow(st);
  if (s.alerted !== s.state || !s.alert_logged) {
    const k = "alert/" + me.email, cur2 = await get(k) || [];
    cur2.push({ id: rand(5), t: Math.floor(now() / 1e3), at: s.state_since, kind: "state", level, sack: s.id, name: s.name, device: dev.id, why: s.risk.why, read: false });
    await set(k, cur2.slice(-500));
    await logAct(s.id, { kind: "alert", level, quiet });
    s.alerted = s.state;
    s.alert_logged = true;
  }
  if (quiet) return;
  s.notified = s.state;
  if (st.push !== false) await sendPush(me, { title: w.title[s.state], body: `${s.name}: ${w.advice[s.state]}`, data: { sack: s.id, state: s.state } });
  if (st.alert_email !== false) {
    try {
      await sendMail({
        to: me.email,
        subject: `FeedGuard: ${s.name}: ${w.title[s.state]}`,
        text: shareText(s, lang),
        html: mailShell(w.title[s.state], `<p style="font-size:16px;margin:0 0 10px"><b style="color:#122019">${esc(s.name)}</b>${s.place ? " \xB7 " + esc(s.place) : ""}</p><p style="font-size:15px;padding:12px 14px;border-radius:6px;background:#f6faf7;border:1px solid #e2ece5;border-left:3px solid ${level === "red" ? "#b91c1c" : "#d97706"};color:#122019">${esc(w.advice[s.state])}</p>
<p style="color:#6b5b3e">CO\u2082 ${s.last?.[1] ?? "\u2013"} ppm \xB7 ${s.last?.[2] ?? "\u2013"}% RH \xB7 ${s.last?.[3] ?? "\u2013"} \xB0C</p><p><a href="${SITE}/app/#/sack/${s.id}">FeedGuard \u2192</a></p>`)
      });
    } catch (e) {
      console.log("alert mail:", e.message);
    }
  }
}
async function sendPush(me, msg) {
  const toks = me.push || [];
  if (!toks.length) return;
  try {
    const tok = env("EXPO_ACCESS_TOKEN");
    const r = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", ...tok ? { authorization: "Bearer " + tok } : {} },
      body: JSON.stringify(toks.map((x) => ({ to: x.token, sound: "default", priority: "high", channelId: "alerts", ...msg })))
    });
    const j = await r.json().catch(() => ({}));
    const gone = (j.data || []).map((d, i) => d?.details?.error === "DeviceNotRegistered" ? toks[i].token : null).filter(Boolean);
    if (gone.length) {
      const a = await get("acct/" + me.email);
      a.push = (a.push || []).filter((x) => !gone.includes(x.token));
      await set("acct/" + me.email, a);
    }
  } catch (e) {
    console.log("push:", e.message);
  }
}
async function buildLog(email, { sack = null, devices = null, days = 90 } = {}) {
  const me = await get("acct/" + email) || {}, from = Math.floor(now() / 1e3) - days * 86400, devs = Object.fromEntries((await devicesOf(email)).map((d) => [d.id, d]));
  const sacks = (await sacksOf(email)).filter((s) => (!sack || s.id === sack) && (!devices || (s.probes || []).some((p) => devices.includes(p.dev))) && (!s.closed || s.closed / 1e3 > from));
  const out = [];
  for (const s of sacks) {
    const rows = await sackRows(s, from), by = {};
    for (const r of rows) if (r[1] != null) {
      const d = new Date((r[0] + 19800) * 1e3).toISOString().slice(0, 10), x = by[d] ||= { day: d, n: 0, co2: 0, co2_max: 0, rh_max: 0, t_max: -99, state: 0 };
      x.n++;
      x.co2 += r[1];
      x.co2_max = Math.max(x.co2_max, r[1]);
      x.rh_max = Math.max(x.rh_max, r[2] ?? 0);
      x.t_max = Math.max(x.t_max, r[3] ?? -99);
    }
    const acts = (await get("act/" + s.id) || []).filter((a) => a.t >= from);
    let st = 0;
    const ch = acts.filter((a) => a.kind === "state");
    for (const x of Object.values(by)) {
      x.co2 = Math.round(x.co2 / x.n);
      const end = Date.parse(x.day) / 1e3 - 19800 + 86400;
      for (const a of ch) if (a.t < end) st = a.state;
      x.state = Math.max(st, ...ch.filter((a) => a.t < end && a.t >= end - 86400).map((a) => a.state), 0);
    }
    const { device, ...pub } = publicSack(s, devs[s.probes?.at(-1)?.dev]);
    out.push({ ...pub, device: device && { name: device.name, online: device.online, last_seen: device.last_seen, battery: device.battery }, readings: rows.length, days: Object.values(by), timeline: acts.map(({ by: by2, dev, ...a }) => a) });
  }
  out.sort(queueSort);
  return {
    farm: me.org || me.name || "",
    village: me.village || "",
    generated: now(),
    days,
    sacks: out,
    note: "FeedGuard is an early warning from CO\u2082, humidity and temperature. It does not measure aflatoxin; only a lab test does."
  };
}
var STN = ["Learning", "Green", "Amber", "Red"];
var ist = (t) => new Date(t * 1e3).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
function actText(a) {
  return a.kind === "state" ? `${STN[a.from]} -> ${STN[a.state]}${a.co2 ? ` (CO2 ${a.co2} ppm)` : ""}` : a.kind === "alert" ? `Alert sent: ${a.level}${a.quiet ? " (held for quiet hours)" : ""}` : a.kind === "probe" ? "Probe placed: " + (a.name || "") : a.kind === "visit" ? `Dairy visit: ${a.text}` : a.kind === "created" ? "Sack added" : `${a.kind}${a.reason ? ": " + a.reason : ""}${a.text ? ": " + a.text : ""}`;
}
function logAs(rep, fmt) {
  const name = `feedguard-log-${new Date(rep.generated).toISOString().slice(0, 10)}`;
  if (fmt === "csv") {
    const c = (v) => {
      let s = String(v ?? "");
      if (/^[=+\-@\t]/.test(s) && !/^-?[\d.]+$/.test(s)) s = "'" + s;
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const L = [["type", "sack", "feed", "supplier", "batch", "date_ist", "state", "co2_avg_ppm", "co2_max_ppm", "humidity_max_pct", "temp_max_c", "detail"]];
    for (const s of rep.sacks) {
      const h = [s.name, s.feed, s.supplier, s.batch];
      for (const d of s.days) L.push(["day", ...h, d.day, STN[d.state], d.co2, d.co2_max, d.rh_max, d.t_max, d.n + " readings"]);
      for (const a of s.timeline) L.push(["event", ...h, ist(a.t), a.state != null ? STN[a.state] : "", "", "", "", "", actText(a)]);
    }
    return new Response("\uFEFF" + L.map((r) => r.map(c).join(",")).join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"`, "cache-control": "no-store" } });
  }
  if (fmt === "pdf") {
    const lines = [{ t: `Farm: ${rep.farm || "-"}   Village: ${rep.village || "-"}` }, { t: `Made ${ist(rep.generated / 1e3)} IST, last ${rep.days} days, ${rep.sacks.length} sack(s).` }, { t: rep.note }];
    for (const s of rep.sacks) {
      lines.push({ h: `${s.name}: ${s.state == null ? "no probe" : STN[s.state]}${s.status !== "open" ? " (" + s.status + ")" : ""}` }, { t: `Feed ${s.feed.replace(/_/g, " ")}, supplier ${s.supplier || "-"}, batch ${s.batch || "-"}, ${s.kg || "?"} kg, opened ${s.opened || "-"}` });
      const w = [75, 60, 80, 80, 85, 80];
      if (s.days.length) {
        lines.push({ cells: ["Day", "State", "CO2 avg", "CO2 highest", "Humidity high", "Temp high"], w, bold: true });
        for (const d of s.days) lines.push({ cells: [d.day, STN[d.state], d.co2 + " ppm", d.co2_max + " ppm", d.rh_max + " %", d.t_max + " \xB0C"], w });
      }
      if (s.timeline.length) {
        lines.push({ cells: ["When (IST)", "What happened"], w: [130, 380], bold: true });
        for (const a of s.timeline.slice(-80)) lines.push({ cells: [ist(a.t), actText(a)], w: [130, 380] });
      }
    }
    return new Response(makePdf({ title: "FeedGuard feed-safety log", lines }), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${name}.pdf"`, "cache-control": "no-store" } });
  }
  return json(200, { ok: true, log: rep });
}
var linkSig = async (id, exp) => (await sha256(`explink:${id}:${exp}:${await pepper()}`)).slice(0, 32);
async function orgOf(email) {
  const o = await get("staff/" + email);
  return o ? get("org/" + o.org) : null;
}
async function viewerOf(email) {
  const o = await orgOf(email);
  return { key: o ? "org:" + o.id : "u:" + email, org: o };
}
var lnk = async (v) => `lnk/${(await sha256(v)).slice(0, 24)}/`;
async function shareFor(viewer, code) {
  const s = /^[A-Z2-9]{6}$/.test(code) ? await get("share/" + code) : null;
  return s && !s.revoked && s.viewers.includes(viewer) ? s : null;
}
async function farmView(code, share, full = false) {
  const me = await get("acct/" + share.owner);
  if (!me || me.revoked) return null;
  const allow = share.devices === "all" ? null : share.devices, devs = (await devicesOf(share.owner)).filter((d) => !allow || allow.includes(d.id));
  const sacks = (await sacksOf(share.owner)).filter((s) => s.status === "open" && (!allow || (s.probes || []).some((p) => !p.to && allow.includes(p.dev)))).map((s) => publicSack(s, devs.find((d) => d.sack === s.id))).sort(queueSort);
  const n = [0, 0, 0, 0];
  for (const s of sacks) if (s.state != null) n[s.state]++;
  return {
    code,
    farm: me.org || me.name || "Farm " + code,
    farmer: me.name || "",
    phone: share.show_phone ? me.phone || "" : "",
    village: me.village || "",
    counts: { learning: n[0], green: n[1], amber: n[2], red: n[3] },
    worst: sacks.length ? Math.max(...sacks.map((s) => s.state ?? 0)) : null,
    offline: devs.filter((d) => !publicDev(d).online).length,
    updated: Math.max(0, ...devs.map((d) => d.last_seen || 0)) || null,
    ...full ? { sacks } : {}
  };
}
var MAP_MIN = 3;
var norm = (s) => clean(s, 60).toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
async function villageMap() {
  const hit = await get("sys/map");
  if (hit && now() - hit.at < 10 * 60 * 1e3) return hit;
  const mod = await get("sys/mapmod") || { hide: [], alias: {} }, areas = {}, sup = {}, mon = (t) => new Date((t + 19800) * 1e3).toISOString().slice(0, 7);
  const grp = (o, name) => {
    let k = norm(name);
    k = mod.alias[k] || k;
    return k ? o[k] ||= { key: k, name: mod.alias[norm(name)] ? k : clean(name, 60), farms: /* @__PURE__ */ new Set(), pos: {}, counts: [0, 0, 0, 0], months: {} } : null;
  };
  for (const a of await all("acct/")) {
    if (!a.map_opt_in || a.revoked || !a.village) continue;
    for (const s of await sacksOf(a.email)) {
      const real = (s.probes || []).filter((p) => !VIRTUAL(p.dev));
      if (!real.length) continue;
      const bad = (await get("act/" + s.id) || []).filter((x) => x.kind === "state" && x.state >= 2);
      for (const g of [grp(areas, a.village), grp(sup, s.supplier)]) {
        if (!g) continue;
        g.farms.add(a.email);
        if (a.geo) g.pos[a.email] = a.geo;
        if (s.status === "open") g.counts[s.state]++;
        const seen = /* @__PURE__ */ new Set();
        for (const b of bad) {
          const k = mon(b.t) + b.state;
          if (!seen.has(k)) {
            seen.add(k);
            const m = g.months[mon(b.t)] ||= { amber: 0, red: 0 };
            m[b.state === 3 ? "red" : "amber"]++;
          }
        }
      }
    }
  }
  const pub = (o, geo) => Object.values(o).filter((g) => g.farms.size >= MAP_MIN && !mod.hide.includes(g.key)).map((g) => {
    const ps = Object.values(g.pos), av = (i) => Math.round(ps.reduce((t, p) => t + p[i], 0) / ps.length * 20) / 20;
    return { key: g.key, name: g.name, farms: g.farms.size, green: g.counts[1], amber: g.counts[2], red: g.counts[3], months: Object.entries(g.months).sort().slice(-12).map(([m, x]) => ({ month: m, ...x })), ...geo ? { pos: ps.length >= MAP_MIN ? [av(0), av(1)] : null } : {} };
  }).sort((a, b) => b.red - a.red || b.amber - a.amber);
  const out = { at: now(), min_farms: MAP_MIN, areas: pub(areas, true), suppliers: pub(sup, false) };
  await set("sys/map", out);
  return out;
}
async function limited(name, who, max, ms) {
  const k = `rl/${name}/` + (await sha256(who)).slice(0, 24), h = (await get(k) || []).filter((x) => now() - x < ms);
  if (h.length >= max) return true;
  await set(k, [...h, now()]);
  return false;
}
var codeOf = (n) => {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => A[b % A.length]).join("");
};
function applyConfig(dev, inc) {
  const c = cfgOf(dev);
  for (const [k, [lo, hi]] of Object.entries(CONFIG_RANGE)) if (inc?.[k] != null && isFinite(+inc[k])) c[k] = Math.min(hi, Math.max(lo, +inc[k]));
  for (const k of ["led", "buzzer"]) if (inc?.[k] != null) c[k] = !!inc[k];
  if (c.red_rise_ppm <= c.amber_rise_ppm || c.red_abs_ppm <= c.amber_abs_ppm) return false;
  dev.config = c;
  dev.cfg_ver = (dev.cfg_ver || 1) + 1;
  return true;
}
function detectLang(text) {
  const S2 = [
    ["gu", /[\u0A80-\u0AFF]/],
    ["pa", /[\u0A00-\u0A7F]/],
    ["or", /[\u0B00-\u0B7F]/],
    ["ta", /[\u0B80-\u0BFF]/],
    ["te", /[\u0C00-\u0C7F]/],
    ["kn", /[\u0C80-\u0CFF]/],
    ["ml", /[\u0D00-\u0D7F]/],
    ["bn", /[\u0980-\u09FF]/],
    ["ur", /[\u0600-\u06FF]/],
    ["hi", /[\u0900-\u097F]/]
  ];
  for (const [l, re] of S2) if (re.test(text)) return l;
  return "en";
}
async function translate(text, from, to) {
  if (!text || from === to) return text;
  const key = "tr/" + await sha256(from + ">" + to + ":" + text);
  const hit = await get(key);
  if (hit) return hit.t;
  try {
    const u = new URL("https://api.mymemory.translated.net/get");
    u.searchParams.set("q", text.slice(0, 480));
    u.searchParams.set("langpair", from + "|" + to);
    const de = env("BREVO_SENDER_EMAIL");
    if (de) u.searchParams.set("de", de);
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), 6e3);
    const r = await fetch(u, { signal: ctl.signal });
    clearTimeout(tm);
    const j = await r.json();
    let out = j?.responseData?.translatedText;
    if (!out || /MYMEMORY WARNING|QUERY LENGTH LIMIT|INVALID LANGUAGE PAIR/i.test(out) || +j?.responseStatus >= 400) return null;
    out = String(out).replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
    await set(key, { t: out, at: now() });
    return out;
  } catch {
    return null;
  }
}
var RELEASE_DEFAULT = {
  // empty url = not published yet; site/releases.json and the admin portal fill these in
  ...Object.fromEntries(["desktop", "mac", "android", "ios", "dairy_android", "dairy_ios"].map((k) => [k, { version: "1.0.0", min: "1.0.0", url: "", sha256: "", notes: "" }])),
  web: { version: VERSION, min: "1.0.0" },
  notice: null
};
var ORIGIN = "";
async function releases() {
  const out = { ...RELEASE_DEFAULT };
  for (const src of [await staticReleases(), await get("sys/releases") || {}]) {
    for (const [k, v] of Object.entries(src || {})) {
      if (v && typeof v === "object" && v.version && out[k] && out[k].version) {
        if (cmpVer(out[k].version, v.version) <= 0) out[k] = { ...out[k], ...v };
      } else out[k] = v;
    }
  }
  return out;
}
async function staticReleases() {
  try {
    const r = await fetch(ORIGIN + "/releases.json", { cache: "no-store" });
    if (r.ok) return await r.json();
  } catch {
  }
  return {};
}
async function staticFirmware() {
  try {
    const r = await fetch(ORIGIN + "/firmware/stable.json", { cache: "no-store" });
    if (!r.ok) return [];
    const j = await r.json();
    return (j.releases || []).map((f) => ({ ...f, static: true }));
  } catch {
    return [];
  }
}
async function latestFirmware(channel = "stable", model = "fg-c3") {
  const list_ = [...await get("fw/index") || [], ...await staticFirmware()];
  const ok = list_.filter((f) => f.model === model && !f.withdrawn && (channel === "beta" ? true : f.channel === "stable"));
  ok.sort((a, b) => cmpVer(b.version, a.version));
  return ok[0] || null;
}
var core_default = async (req, context) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api/, "").replace(/\/+$/, "") || "/";
  const method = req.method;
  ORIGIN = url.origin;
  let body = {};
  const ctype = req.headers.get("content-type") || "";
  if (method !== "GET" && method !== "HEAD" && ctype.includes("json")) {
    try {
      body = await req.json();
    } catch {
      return json(400, { error: "Body is not valid JSON." });
    }
  }
  try {
    return await route(req, url, path, method, body, context);
  } catch (e) {
    console.error("api error", path, e);
    return json(500, { error: "Server error: " + clean(e.message, 200) });
  }
};
async function route(req, url, path, method, body, context) {
  const ip = context?.ip || "x";
  if (path === "/" || path === "/health") {
    return json(200, {
      ok: true,
      service: "feedguard-api",
      version: VERSION,
      code: globalThis.__fgCode || "built-in",
      mailer: env("BREVO_API_KEY") && env("BREVO_SENDER_EMAIL") ? "brevo" : null,
      time: now()
    });
  }
  if (method === "POST" && path === "/auth/request") return authRequest(body, req, false);
  if (method === "POST" && path === "/auth/verify") return authVerify(body, req, false);
  if (method === "POST" && path === "/admin/auth/request") return authRequest(body, req, true);
  if (method === "POST" && path === "/admin/auth/verify") return authVerify(body, req, true);
  if (method === "GET" && path === "/app/latest") {
    const rel = await releases();
    const plat = clean(url.searchParams.get("platform"), 16) || "web";
    const running = clean(url.searchParams.get("v"), 20);
    const r = rel[plat] || rel.web;
    return json(200, {
      ok: true,
      platform: plat,
      latest: r.version,
      min: r.min || "",
      url: r.url || "",
      sha256: r.sha256 || "",
      notes: r.notes || "",
      notice: rel.notice || null,
      update: running ? cmpVer(running, r.version) < 0 : false,
      required: running && r.min ? cmpVer(running, r.min) < 0 : false
    });
  }
  if (method === "GET" && path === "/firmware/latest") {
    const fw = await latestFirmware(
      clean(url.searchParams.get("channel"), 10) || "stable",
      clean(url.searchParams.get("model"), 20) || "fg-c3"
    );
    const running = clean(url.searchParams.get("v"), 20);
    if (!fw) return json(200, { ok: true, firmware: null });
    return json(200, {
      ok: true,
      update: running ? cmpVer(running, fw.version) < 0 : null,
      firmware: {
        version: fw.version,
        model: fw.model,
        channel: fw.channel,
        size: fw.size,
        sha256: fw.sha256,
        notes: fw.notes,
        published: fw.published,
        url: "/api/firmware/file/" + encodeURIComponent(fw.version)
      }
    });
  }
  let m;
  if (method === "GET" && (m = path.match(/^\/firmware\/file\/([0-9A-Za-z.\-]+)$/))) {
    const bin = await db().get("fwbin/" + m[1], { type: "arrayBuffer" });
    if (!bin) {
      const st = (await staticFirmware()).find((f) => f.version === m[1]);
      if (st) return Response.redirect(url.origin + st.file, 302);
      return json(404, { error: "No such firmware." });
    }
    return new Response(bin, { headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="feedguard-${m[1]}.bin"`,
      "cache-control": "public, max-age=3600"
    } });
  }
  if (method === "POST" && path === "/support") {
    const name = clean(body.name, 100), email2 = clean(body.email, 254).toLowerCase();
    const topic = clean(body.topic, 60) || "General", message = clean(body.message, 4e3);
    if (!isEmail(email2) || message.length < 5) return json(400, { error: "Add your email and a message." });
    const rk = "rl/support/" + await sha256(ip);
    const hits = (await get(rk) || []).filter((x) => now() - x < 3600 * 1e3);
    if (hits.length >= 5) return json(429, { error: "Too many messages. Try again in an hour." });
    await set(rk, [...hits, now()]);
    const id = "T" + Date.now().toString(36).toUpperCase();
    await set("ticket/" + id, { id, name, email: email2, topic, message, t: now(), status: "open", replies: [] });
    const owner = env("FEEDGUARD_SUPPORT_EMAIL");
    let forwarded = false, acked = false;
    if (owner) {
      try {
        await sendMail({
          to: owner,
          replyTo: email2,
          subject: `[FeedGuard ${id}] ${topic} \u2014 ${name || email2}`,
          html: mailShell("New support message", `<p><b>From:</b> ${esc(name)} &lt;${esc(email2)}&gt;<br><b>Topic:</b> ${esc(topic)}<br><b>Ticket:</b> ${id}</p>
${mailQuote(esc(message))}`)
        });
        forwarded = true;
      } catch {
      }
    }
    try {
      await sendMail({
        to: email2,
        subject: `We got your message (${id})`,
        html: mailShell("Thanks \u2014 we've got your message", `<p>Hi ${esc(name || "there")},</p><p>Your ticket number is <b>${id}</b>. We usually reply within one working day.</p>
${mailQuote(esc(message))}`)
      });
      acked = true;
    } catch {
    }
    return json(200, { ok: true, ticket: id, forwarded, acked });
  }
  if (method === "POST" && path === "/devices/claim") {
    const id = clean(body.id, 20).toLowerCase(), code = clean(body.code, 6), tok = clean(body.token, 80);
    if (!/^[0-9a-f]{12}$/.test(id) || !/^\d{6}$/.test(code) || tok.length < 16) return json(400, { error: "bad claim" });
    const rk = "rl/claim/" + id;
    const hits = (await get(rk) || []).filter((x) => now() - x < 3600 * 1e3);
    if (hits.length >= 10) return json(429, { error: "too many claims" });
    await set(rk, [...hits, now()]);
    if (await limited("claimip", ip, 30, 36e5)) return json(429, { error: "too many claims" });
    const held = await get("claim/" + code);
    if (held && held.id !== id && now() - held.t < 20 * 60 * 1e3) return json(409, { error: "code in use", retry: true });
    await set("claim/" + code, { id, token_hash: await sha256(tok), fw: clean(body.fw, 20), hw: clean(body.hw, 20), t: now() });
    return json(200, { ok: true });
  }
  if (method === "POST" && path === "/ingest") {
    const id = clean(req.headers.get("x-device-id"), 20).toLowerCase(), tok = bearer(req);
    if (!/^[0-9a-f]{12}$/.test(id) || !tok) return json(401, { error: "device auth missing" });
    const dev = await get("dev/" + id);
    if (!dev || !dev.owner) return json(403, { error: "not paired", needs_pairing: true });
    if (dev.token_hash !== await sha256(tok)) return json(403, { error: "bad device token", needs_pairing: true });
    if (body.rssi != null) dev.rssi = Math.round(+body.rssi) || null;
    const res = await takeRows(dev, body, "wifi", MAX_ROWS), fw = await latestFirmware(dev.channel || "stable", dev.hw || "fg-c3");
    return json(200, {
      ok: true,
      accepted: res.accepted,
      alerts: res.alerts,
      time: Math.floor(now() / 1e3),
      cfg_ver: dev.cfg_ver || 1,
      config: cfgOf(dev),
      newsack: dev.newsack || void 0,
      sack: res.sack ? { name: res.sack.name, state: res.sack.state } : null,
      ota: dev.fw_pending ? { version: dev.fw_pending.version, url: dev.fw_pending.url, sha256: dev.fw_pending.sha256, size: dev.fw_pending.size } : void 0,
      fw_latest: fw ? fw.version : null,
      fw_update: fw && dev.fw ? cmpVer(dev.fw, fw.version) < 0 : false
    });
  }
  if (method === "GET" && (m = path.match(/^\/log\/([0-9a-f]{20})\.(\d{10})\.([0-9a-f]{32})$/))) {
    if (await limited("log", ip, 120, 36e5)) return json(429, { error: "Too many requests. Try again later." });
    const L = await get("explink/" + m[1]);
    if (m[3] !== await linkSig(m[1], m[2]) || !L) return json(404, { error: "This link is not valid." });
    if (L.revoked) return json(410, { error: "The farmer has turned this link off.", revoked: true });
    if (+m[2] * 1e3 < now()) return json(410, { error: "This link has expired. Ask the farmer for a new one.", expired: true });
    return logAs(await buildLog(L.owner, { sack: L.sack, days: L.days }), url.searchParams.get("format"));
  }
  if (path.startsWith("/admin/")) return adminRoute(req, url, path, method, body);
  const s = await sessionFor(req, "user");
  if (!s) return json(401, { error: "Please sign in again.", signin: true });
  const me = s.acct, email = me.email;
  if (path === "/me" && method === "GET") {
    const org = await orgOf(email), rel = await releases();
    return json(200, { ok: true, account: publicAcct(me), slots: await kitSlots(me), paired: (await devicesOf(email)).length, notice: rel.notice || null, org: org ? { id: org.id, name: org.name } : null });
  }
  if (path === "/me" && method === "POST") {
    for (const f of ["name", "org", "role", "phone", "village"]) if (body[f] != null) me[f] = clean(body[f], f === "village" ? 60 : 120);
    if (body.geo !== void 0) {
      const g = body.geo;
      me.geo = Array.isArray(g) && Math.abs(+g[0]) <= 90 && Math.abs(+g[1]) <= 180 ? [+(+g[0]).toFixed(2), +(+g[1]).toFixed(2)] : null;
    }
    if (body.map_opt_in !== void 0) me.map_opt_in = !!body.map_opt_in;
    const st = body.settings;
    if (st && typeof st === "object") {
      const hm = (v, d) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d, old = me.settings || {};
      me.settings = { ...old, ...LANGS.includes(st.lang) ? { lang: st.lang } : {} };
      for (const f of ["alert_email", "push"]) if (st[f] !== void 0) me.settings[f] = !!st[f];
      if (st.quiet) me.settings.quiet = { on: !!st.quiet.on, from: hm(st.quiet.from, "22:00"), to: hm(st.quiet.to, "06:00") };
    }
    await set("acct/" + email, me);
    if (body.map_opt_in !== void 0 || body.village != null || body.geo !== void 0) await del("sys/map");
    return json(200, { ok: true, account: publicAcct(me) });
  }
  if (path === "/me/delete" && method === "POST") {
    if (body.confirm !== "DELETE") return json(400, { error: "Type DELETE to confirm." });
    const o = await own(email), wipe = async (p) => {
      const ks = await list(p);
      for (let i = 0; i < ks.length; i += 20) await Promise.all(ks.slice(i, i + 20).map(del));
    };
    for (const x of await sacksOf(email)) await del("act/" + x.id);
    for (const d of await devicesOf(email)) {
      d.sack = null;
      await dropDevice(d);
      await wipe(`rd/${d.id}/`);
      await del("dev/" + d.id);
    }
    for (const x of await all(`shareidx/${o}/`)) {
      const sh = await get("share/" + x.code);
      if (sh) {
        sh.revoked = true;
        sh.owner = "";
        await set("share/" + x.code, sh);
      }
      await del("visits/" + x.code);
    }
    for (const x of await all(`explidx/${o}/`)) await del("explink/" + x.id);
    for (const p of ["sack", "devidx", "shareidx", "explidx"]) await wipe(`${p}/${o}/`);
    for (const k of await list("ticket/")) {
      const x = await get(k);
      if (x?.email === email) await del(k);
    }
    for (const k of await list("sess/")) {
      const x = await get(k);
      if (x?.email === email && x.kind === "user") await del(k);
    }
    await del("alert/" + email);
    await del("acct/" + email);
    await del("sys/map");
    return json(200, { ok: true });
  }
  if (path === "/push" && method === "POST") {
    const token = clean(body.token, 200);
    if (!/^Expo(nent)?PushToken\[[\w-]+\]$/.test(token)) return json(400, { error: "Not an Expo push token." });
    me.push = (me.push || []).filter((x) => x.token !== token);
    if (!body.remove) me.push.push({ token, platform: clean(body.platform, 12), t: now() });
    me.push = me.push.slice(-8);
    await set("acct/" + email, me);
    return json(200, { ok: true, phones: me.push.length });
  }
  if (path === "/signout" && method === "POST") {
    await del("sess/" + s.tokHash);
    return json(200, { ok: true });
  }
  if (path === "/sessions/signout-others" && method === "POST") {
    let n = 0;
    for (const k of await list("sess/")) {
      const x = await get(k);
      if (x && x.email === email && x.kind === "user" && k !== "sess/" + s.tokHash) {
        await del(k);
        n++;
      }
    }
    return json(200, { ok: true, signed_out: n });
  }
  if (path === "/kit/activate" && method === "POST") {
    if (await limited("kit", email, 10, 36e5)) return json(429, { error: "Too many tries. Wait an hour." });
    const code = clean(body.code, 40).toUpperCase().replace(/[^A-Z0-9]/g, "");
    const h = await sha256("fgkit:" + code), kit = code.length >= 8 ? await get("kit/" + h) : null;
    if (!kit || kit.revoked) return json(404, { error: "That code is not valid. Check the card in the kit box." });
    if (kit.owner && kit.owner !== email) return json(409, { error: "This kit is already activated on another account." });
    if (!kit.owner) {
      kit.owner = email;
      kit.activated = now();
      await set("kit/" + h, kit);
      await audit(email, "kit activated", kit.label || h.slice(0, 8));
    }
    me.kits = [.../* @__PURE__ */ new Set([...me.kits || [], h])];
    await set("acct/" + email, me);
    return json(200, { ok: true, slots: await kitSlots(me), kit: { label: kit.label, slots: kit.slots } });
  }
  if (path === "/home" && method === "GET") {
    const devs = await devicesOf(email), sacks = (await sacksOf(email)).filter((x) => x.status === "open");
    const a = await get("alert/" + email) || [];
    return json(200, { ok: true, sacks: sacks.map((x) => publicSack(x, devs.find((d) => d.sack === x.id))).sort(queueSort), devices: devs.map(publicDev), unread: a.filter((x) => !x.read).length, updated: now() });
  }
  if (path === "/sacks" && method === "GET") {
    const devs = await devicesOf(email), st = url.searchParams.get("status") || "open";
    return json(200, { ok: true, sacks: (await sacksOf(email)).filter((x) => st === "all" || x.status === st).map((x) => publicSack(x, devs.find((d) => d.sack === x.id))).sort(queueSort) });
  }
  if (path === "/sacks" && method === "POST") {
    const dev = body.device ? await get("dev/" + clean(body.device, 12)) : null;
    if (body.device && (!dev || dev.owner !== email)) return json(404, { error: "Probe not found on your account." });
    if ((await list(`sack/${await own(email)}/`)).length >= 2e3) return json(400, { error: "Too many sacks on this account." });
    const x = await newSack(me, body);
    if (dev) await assign(dev, x, { by: email });
    return json(200, { ok: true, sack: publicSack(x, dev) });
  }
  if (m = path.match(/^\/sacks\/([0-9a-z]+)(\/.*)?$/)) {
    const x = await getSack(email, m[1]), sub = m[2] || "";
    if (!x) return json(404, { error: "Sack not found." });
    const dev = (await devicesOf(email)).find((d) => d.sack === x.id);
    if (!sub && method === "GET") {
      const to = Math.floor(now() / 1e3) + 3600, days = Math.min(120, Math.max(1, +url.searchParams.get("days") || 7)), rows = await sackRows(x, to - days * 86400, to), c = cfgOf(dev);
      const b = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => baselineAt(x.risk, c, i * 10800));
      return json(200, {
        ok: true,
        sack: publicSack(x, dev),
        rows,
        baseline: b[0] && { slots: b.map((v) => Math.round(v.mean)), amber: Math.round(b[0].amber), red: Math.round(Math.max(c.red_rise_ppm, b[0].amber * 2)) },
        limits: c,
        timeline: (await get("act/" + x.id) || []).slice(-200).reverse(),
        share_text: x.state >= 2 ? shareText(x, me.settings?.lang || "en") : ""
      });
    }
    if (!sub && method === "POST") {
      const y = sackFields(body, x);
      if (!y.name) y.name = x.name;
      await putSack(y);
      if (y.supplier !== x.supplier) await del("sys/map");
      return json(200, { ok: true, sack: publicSack(y, dev) });
    }
    if (sub === "/probe" && method === "POST") {
      const d = await get("dev/" + clean(body.device, 12));
      if (!d || d.owner !== email) return json(404, { error: "Probe not found on your account." });
      if (x.status !== "open") return json(400, { error: "This sack is closed." });
      await assign(d, x, { by: email });
      return json(200, { ok: true, sack: publicSack(x, d), device: publicDev(d) });
    }
    if (sub === "/action" && method === "POST") {
      const a = clean(body.action, 12), reason = clean(body.reason, 200);
      if (!(a in ACTIONS)) return json(400, { error: "Unknown action." });
      if (a === "discarded" && !reason) return json(400, { error: "Say why the sack was discarded." });
      if (x.status !== "open") return json(400, { error: "This sack is closed." });
      if (a === "dried" && x.state === 3) return json(400, { error: "A red sack can't be made safe by drying. Do not feed it to animals." });
      await logAct(x.id, { kind: a, reason, text: clean(body.text, 300), by: email });
      if (a === "moved") {
        if (body.place != null) x.place = clean(body.place, 40);
        await putSack(x);
      }
      if (ACTIONS[a]) {
        if (dev) {
          await unassign(dev);
          await set("dev/" + dev.id, dev);
        }
        const y = await getSack(email, x.id);
        y.status = ACTIONS[a];
        y.closed = now();
        y.reason = reason;
        await putSack(y);
        await del("sys/map");
        return json(200, { ok: true, sack: publicSack(y) });
      }
      if (a === "dried" && dev) {
        const at = Math.floor(now() / 1e3);
        dev.sack = null;
        await assign(dev, x, { at, by: email });
        await del("sys/map");
      }
      return json(200, { ok: true, sack: publicSack(x, dev) });
    }
    if (sub === "/delete" && method === "POST") {
      if (dev) {
        await unassign(dev);
        await set("dev/" + dev.id, dev);
      }
      await del(await sackKey(email, x.id));
      await del("act/" + x.id);
      await del("sys/map");
      return json(200, { ok: true });
    }
    return json(404, { error: "Not found" });
  }
  if (path === "/devices" && method === "GET") return json(200, { ok: true, devices: (await devicesOf(email)).map(publicDev), slots: await kitSlots(me) });
  if (path === "/devices/pair" && method === "POST") {
    const id = clean(body.device_id, 20).toLowerCase().replace(/[^0-9a-f]/g, ""), tok = clean(body.token, 80);
    if (id.length !== 12 || tok.length < 16) return json(400, { error: "Could not read the probe's ID. Hold BOOT for 2 s and try again." });
    return pairDevice(me, { id, token_hash: await sha256(tok), name: body.name, fw: body.fw, hw: body.hw });
  }
  if (path === "/devices/pair-code" && method === "POST") {
    if (await limited("paircode", email, 20, 6e5)) return json(429, { error: "Too many tries. Wait 10 minutes." });
    const code = clean(body.code, 10).replace(/\D/g, ""), c = code.length === 6 ? await get("claim/" + code) : null;
    if (!c || now() - c.t > 20 * 60 * 1e3) return json(404, { error: `That code isn't valid yet. Wait until the setup page says "Connected", then try again. Codes last 20 minutes.` });
    const r = await pairDevice(me, { id: c.id, token_hash: c.token_hash, name: body.name, fw: c.fw, hw: c.hw });
    if (r.status === 200) await del("claim/" + code);
    return r;
  }
  if (m = path.match(/^\/devices\/([0-9a-f]{12})(\/.*)?$/)) {
    const id = m[1], sub = m[2] || "", dev = await get("dev/" + id);
    if (!dev || dev.owner !== email) return json(404, { error: "Probe not found on your account." });
    if (!sub && method === "GET") return json(200, { ok: true, device: publicDev(dev) });
    if (!sub && method === "POST") {
      if (body.name) dev.name = clean(body.name, 40);
      if (body.channel) dev.channel = body.channel === "beta" ? "beta" : "stable";
      await set("dev/" + id, dev);
      return json(200, { ok: true, device: publicDev(dev) });
    }
    if (sub === "/config" && method === "POST") {
      if (!applyConfig(dev, body.config)) return json(400, { error: "Red limits must be higher than amber limits." });
      await set("dev/" + id, dev);
      return json(200, { ok: true, device: publicDev(dev) });
    }
    if (sub === "/readings" && method === "GET") {
      const to = +url.searchParams.get("to") || Math.floor(now() / 1e3) + 3600, from = Math.max(+url.searchParams.get("from") || to - 86400, to - 120 * 86400);
      return json(200, { ok: true, rows: await readRows(id, from, to), columns: ["t", "co2_ppm", "rh_pct", "temp_c", "battery_pct", "state", "flags"] });
    }
    if (sub === "/upload" && method === "POST") {
      const r = await takeRows(dev, body, "bluetooth", 2e4);
      return json(200, { ok: true, accepted: r.accepted, alerts: r.alerts, cfg_ver: dev.cfg_ver || 1, config: cfgOf(dev), newsack: dev.newsack || void 0, time: Math.floor(now() / 1e3) });
    }
    if (sub === "/ota-wifi" && method === "POST") {
      if (body.cancel) {
        dev.fw_pending = null;
        await set("dev/" + id, dev);
        return json(200, { ok: true, device: publicDev(dev) });
      }
      const fw = await latestFirmware(dev.channel || "stable", dev.hw || "fg-c3");
      if (!fw) return json(404, { error: "No firmware published yet." });
      if (dev.fw && cmpVer(dev.fw, fw.version) >= 0) return json(400, { error: `This probe already runs ${dev.fw}.` });
      dev.fw_pending = { version: fw.version, url: fw.static ? fw.file : "/api/firmware/file/" + encodeURIComponent(fw.version), sha256: fw.sha256, size: fw.size, requested: now() };
      await set("dev/" + id, dev);
      return json(200, { ok: true, device: publicDev(dev) });
    }
    if (sub === "/firmware-done" && method === "POST") {
      dev.fw = clean(body.version, 20);
      dev.fw_pending = null;
      dev.fw_updated = now();
      await set("dev/" + id, dev);
      await audit(email, "probe firmware updated", id + " \u2192 " + dev.fw);
      return json(200, { ok: true, device: publicDev(dev) });
    }
    if (sub === "/unpair" && method === "POST") {
      await dropDevice(dev);
      await audit(email, "probe removed", id);
      return json(200, { ok: true });
    }
    return json(404, { error: "Not found" });
  }
  if (path === "/alerts" && method === "GET") {
    const a = (await get("alert/" + email) || []).slice(-300).reverse();
    return json(200, { ok: true, alerts: a, unread: a.filter((x) => !x.read).length });
  }
  if (path === "/alerts/read" && method === "POST") {
    const a = await get("alert/" + email) || [];
    for (const x of a) x.read = true;
    await set("alert/" + email, a);
    return json(200, { ok: true });
  }
  if (path === "/log" && method === "GET") return logAs(await buildLog(email, { sack: clean(url.searchParams.get("sack"), 24) || null, days: Math.min(365, Math.max(1, +url.searchParams.get("days") || 90)) }), url.searchParams.get("format"));
  if (path === "/log/links" && method === "GET") return json(200, { ok: true, links: (await all(`explidx/${await own(email)}/`)).sort((a, b) => b.created - a.created) });
  if (path === "/log/links" && method === "POST") {
    const sack = body.sack ? await getSack(email, clean(body.sack, 24)) : null;
    if (body.sack && !sack) return json(404, { error: "Sack not found." });
    const id = rand(10), exp = Math.floor(now() / 1e3) + Math.round(Math.min(90, Math.max(1 / 1440, +body.valid_days || 7)) * 86400), days = Math.min(365, Math.max(1, Math.round(+body.days || 90)));
    const link = `${SITE}/log/?k=${id}.${exp}.${await linkSig(id, exp)}`, rec = { id, owner: email, sack: sack?.id || null, days, expires: exp * 1e3, created: now(), label: clean(body.label, 60) || sack?.name || "", revoked: false };
    await set("explink/" + id, rec);
    await set(`explidx/${await own(email)}/${id}`, { ...rec, link, owner: void 0 });
    return json(200, { ok: true, link, id, expires: rec.expires });
  }
  if (path === "/log/links/revoke" && method === "POST") {
    const id = clean(body.id, 20), L = await get("explink/" + id);
    if (!L || L.owner !== email) return json(404, { error: "Link not found." });
    L.revoked = true;
    await set("explink/" + id, L);
    const k = `explidx/${await own(email)}/${id}`;
    await set(k, { ...await get(k), revoked: true });
    return json(200, { ok: true });
  }
  if (path === "/shares" && method === "GET") {
    const out = [];
    for (const x of await all(`shareidx/${await own(email)}/`)) {
      const sh = await get("share/" + x.code);
      if (sh && !sh.revoked) out.push({ code: sh.code, devices: sh.devices, created: sh.created, label: sh.label, joined: sh.names || [] });
    }
    return json(200, { ok: true, shares: out });
  }
  if (path === "/shares" && method === "POST") {
    const mine = new Set((await devicesOf(email)).map((d) => d.id)), devices = body.devices === "all" || !Array.isArray(body.devices) ? "all" : body.devices.map(String).filter((d) => mine.has(d));
    if (!devices.length) return json(400, { error: "Choose at least one probe." });
    let code;
    do
      code = codeOf(6);
    while (await get("share/" + code));
    await set("share/" + code, { code, owner: email, devices, created: now(), label: clean(body.label, 60), show_phone: !!body.show_phone, viewers: [], names: [] });
    await set(`shareidx/${await own(email)}/${code}`, { code });
    return json(200, { ok: true, code, link: `${SITE}/dairy/?code=${code}` });
  }
  if (path === "/shares/revoke" && method === "POST") {
    const code = clean(body.code, 6).toUpperCase(), sh = await get("share/" + code);
    if (!sh || sh.owner !== email) return json(404, { error: "Code not found." });
    sh.revoked = true;
    await set("share/" + code, sh);
    await del(`shareidx/${await own(email)}/${code}`);
    return json(200, { ok: true });
  }
  if (path === "/map" && method === "GET") return json(200, { ok: true, ...await villageMap(), opted_in: !!me.map_opt_in, village: me.village || "" });
  if (path.startsWith("/dairy/")) {
    const v = await viewerOf(email), base = await lnk(v.key);
    if (path === "/dairy/join" && method === "POST") {
      if (await limited("join", email, 10, 6e5) || await limited("joinip", ip, 30, 6e5)) return json(429, { error: "Too many tries. Wait 10 minutes." });
      const code = clean(body.code, 12).toUpperCase().replace(/[^A-Z0-9]/g, ""), sh = code.length === 6 ? await get("share/" + code) : null;
      if (!sh || sh.revoked) return json(404, { error: "That code is not valid. Ask the farmer for a new one." });
      if (!sh.viewers.includes(v.key)) {
        sh.viewers.push(v.key);
        sh.names = [...sh.names || [], { name: v.org?.name || me.org || me.name || "Dairy", t: now() }];
        await set("share/" + code, sh);
        await audit(email, "dairy joined farm", code);
      }
      await set(base + code, { code, t: now() });
      return json(200, { ok: true, farm: await farmView(code, sh) });
    }
    if (path === "/dairy/farms" && method === "GET") {
      const farms = [];
      for (const k of await list(base)) {
        const code = k.split("/").pop(), sh = await shareFor(v.key, code);
        const f = sh && await farmView(code, sh);
        if (f) farms.push(f);
        else await del(k);
      }
      farms.sort((a, b) => (b.worst ?? -1) - (a.worst ?? -1) || a.farm.localeCompare(b.farm));
      return json(200, { ok: true, org: v.org ? { name: v.org.name } : null, farms, updated: now() });
    }
    if (path === "/dairy/map" && method === "GET") return json(200, { ok: true, ...await villageMap() });
    if (m = path.match(/^\/dairy\/farms\/([A-Z2-9]{6})(\/.*)?$/)) {
      const sh = await shareFor(v.key, m[1]), sub = m[2] || "";
      if (!sh) return json(404, { error: "This farm is no longer shared with you." });
      const allow = sh.devices === "all" ? null : sh.devices;
      if (!sub && method === "GET") return json(200, { ok: true, farm: await farmView(m[1], sh, true), visits: (await get("visits/" + m[1]) || []).slice(-50).reverse() });
      if (sub === "/log" && method === "GET") {
        const id = clean(url.searchParams.get("sack"), 24) || null, rep = await buildLog(sh.owner, { sack: id, devices: allow, days: Math.min(180, Math.max(1, +url.searchParams.get("days") || 30)) });
        if (id && !rep.sacks.length) return json(404, { error: "That sack is not shared with you." });
        return logAs(rep, url.searchParams.get("format"));
      }
      if (sub === "/visit" && method === "POST") {
        const text = clean(body.text, 600);
        if (!text) return json(400, { error: "Write a note first." });
        const sackId = clean(body.sack, 24), x = sackId ? await getSack(sh.owner, sackId) : null;
        if (sackId && (!x || allow && !(x.probes || []).some((p) => allow.includes(p.dev)))) return json(404, { error: "That sack is not shared with you." });
        const k = "visits/" + m[1], a = await get(k) || [], rec = { id: rand(5), t: Math.floor(now() / 1e3), by: me.name || v.org?.name || "Dairy", text, sack: x?.id || null, sack_name: x?.name || "" };
        a.push(rec);
        await set(k, a.slice(-500));
        if (x) await logAct(x.id, { kind: "visit", text, name: rec.by });
        const ak = "alert/" + sh.owner, al = await get(ak) || [];
        al.push({ id: rand(5), t: rec.t, kind: "visit", level: "info", sack: x?.id || null, name: rec.by, text, read: false });
        await set(ak, al.slice(-500));
        return json(200, { ok: true, visit: rec });
      }
      if (sub === "/leave" && method === "POST") {
        sh.viewers = sh.viewers.filter((q2) => q2 !== v.key);
        await set("share/" + m[1], sh);
        await del(base + m[1]);
        return json(200, { ok: true });
      }
    }
    return json(404, { error: "Not found" });
  }
  if (path === "/translate" && method === "POST") {
    if (await limited("tr", email, 200, 36e5)) return json(429, { error: "Too many requests." });
    const text = clean(body.text, 480), to = LANGS.includes(body.to) ? body.to : "en", from = LANGS.includes(body.from) ? body.from : detectLang(text), out = await translate(text, from, to);
    return json(200, { ok: true, text: out || text, translated: !!out && from !== to, from });
  }
  return json(404, { error: "Not found", path });
}
async function adminRoute(req, url, path, method, body) {
  const s = await sessionFor(req, "admin");
  if (!s) return json(401, { error: "Admin sign-in needed.", signin: true });
  const role = await isAdmin(s.email);
  if (!role) return json(403, { error: "No longer an administrator." });
  const who = s.email;
  const write = method !== "GET";
  if (write) await audit(who, method + " " + path, JSON.stringify(body).slice(0, 200));
  if (path === "/admin/whoami") return json(200, { ok: true, email: who, role });
  if (path === "/admin/status") {
    const accts = await list("acct/"), devs = await list("dev/"), tickets = await list("ticket/");
    let online = 0, paired = 0;
    for (const k of devs) {
      const d = await get(k);
      if (d?.owner) paired++;
      if (d?.last_seen && now() - d.last_seen < offlineAfter(d)) online++;
    }
    let open = 0;
    for (const k of tickets) {
      const t = await get(k);
      if (t?.status === "open") open++;
    }
    const mails = (await list("mail/")).length;
    return json(200, {
      ok: true,
      version: VERSION,
      users: accts.length,
      probes: devs.length,
      paired,
      online,
      code: globalThis.__fgCode || "built-in",
      sacks: (await list("sack/")).length,
      orgs: (await list("org/")).length,
      tickets_open: open,
      mails_sent: mails,
      mailer: { configured: !!(env("BREVO_API_KEY") && env("BREVO_SENDER_EMAIL")), sender_set: !!env("BREVO_SENDER_EMAIL"), support_set: !!env("FEEDGUARD_SUPPORT_EMAIL") },
      firmware: await latestFirmware("stable"),
      releases: await releases()
    });
  }
  if (path === "/admin/users" && method === "GET") {
    const out = [];
    for (const k of await list("acct/")) {
      const a = await get(k);
      if (a) out.push({ ...publicAcct(a), last_seen: a.last_seen, revoked: !!a.revoked, last_client: a.last_client });
    }
    const devs = [];
    for (const k of await list("dev/")) {
      const d = await get(k);
      if (d) devs.push(d);
    }
    for (const u of out) u.probes = devs.filter((d) => d.owner === u.email).length;
    out.sort((a, b) => (b.last_seen || 0) - (a.last_seen || 0));
    return json(200, { ok: true, users: out });
  }
  if (path === "/admin/users/revoke" && method === "POST") {
    const e = clean(body.email, 254).toLowerCase();
    const a = await get("acct/" + e);
    if (!a) return json(404, { error: "No such user." });
    a.revoked = !body.restore;
    a.revoked_at = body.restore ? null : now();
    await set("acct/" + e, a);
    if (a.revoked) for (const k of await list("sess/")) {
      const x = await get(k);
      if (x?.email === e) await del(k);
    }
    return json(200, { ok: true, revoked: a.revoked });
  }
  if (path === "/admin/devices" && method === "GET") {
    const out = [];
    for (const k of await list("dev/")) {
      const d = await get(k);
      if (d) {
        const sk = d.sack && await getSack(d.owner, d.sack);
        out.push({ ...publicDev(d), owner: d.owner, sack_name: sk?.name || "", state: sk ? sk.state : null });
      }
    }
    out.sort((a, b) => (b.last_seen || 0) - (a.last_seen || 0));
    return json(200, { ok: true, devices: out });
  }
  if (path === "/admin/devices/release" && method === "POST") {
    const id = clean(body.id, 12);
    const d = await get("dev/" + id);
    if (!d) return json(404, { error: "No such probe." });
    await dropDevice(d);
    return json(200, { ok: true });
  }
  if (path === "/admin/kits" && method === "GET") {
    const out = [];
    for (const k of await list("kit/")) {
      const x = await get(k);
      if (x) out.push({ hash: k.slice(4, 16), label: x.label, slots: x.slots, owner: x.owner || null, created: x.created, activated: x.activated || null, revoked: !!x.revoked });
    }
    out.sort((a, b) => b.created - a.created);
    return json(200, { ok: true, kits: out });
  }
  if (path === "/admin/kits" && method === "POST") {
    const n = Math.min(200, Math.max(1, +body.count || 1));
    const slots = Math.min(20, Math.max(1, +body.slots || PAIR_SLOTS_DEFAULT));
    const label = clean(body.label, 40) || "Batch " + (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", codes = [];
    for (let i = 0; i < n; i++) {
      const r = crypto.getRandomValues(new Uint8Array(12));
      const c = Array.from(r, (b) => A[b % A.length]).join("");
      const pretty = "FG-" + c.slice(0, 4) + "-" + c.slice(4, 8) + "-" + c.slice(8, 12);
      const h = await sha256("fgkit:" + ("FG" + c));
      await set("kit/" + h, { label: label + " #" + (i + 1), slots, created: now(), by: who });
      codes.push(pretty);
    }
    return json(200, { ok: true, codes, note: "Shown once. Only a hash is stored \u2014 save these now." });
  }
  if (path === "/admin/kits/revoke" && method === "POST") {
    const pre = clean(body.hash, 16);
    for (const k of await list("kit/" + pre)) {
      const x = await get(k);
      x.revoked = !body.restore;
      await set(k, x);
    }
    return json(200, { ok: true });
  }
  if (path === "/admin/firmware" && method === "GET") {
    const fw = [...await get("fw/index") || [], ...await staticFirmware()].sort((a, b) => cmpVer(b.version, a.version));
    return json(200, { ok: true, firmware: fw });
  }
  if (path === "/admin/firmware/upload" && method === "POST") {
    const version = clean(url.searchParams.get("version"), 20);
    const channel = url.searchParams.get("channel") === "beta" ? "beta" : "stable";
    const model = clean(url.searchParams.get("model"), 20) || "fg-c3";
    const notes = clean(url.searchParams.get("notes"), 600);
    if (!/^\d+\.\d+\.\d+$/.test(version)) return json(400, { error: "Version must look like 1.2.3" });
    const buf = new Uint8Array(await req.arrayBuffer());
    if (buf.length < 5e4 || buf[0] !== 233) return json(400, { error: "This is not an ESP32 app image (.bin should start with 0xE9)." });
    const idx = await get("fw/index") || [];
    if (idx.find((f) => f.version === version && f.model === model)) return json(409, { error: "That version already exists. Never reuse a version number." });
    const sha = await sha256(buf);
    await db().set("fwbin/" + version, buf);
    idx.push({ version, model, channel, size: buf.length, sha256: sha, notes, published: now(), by: who });
    await set("fw/index", idx);
    return json(200, { ok: true, version, sha256: sha, size: buf.length });
  }
  if (path === "/admin/firmware/edit" && method === "POST") {
    const idx = await get("fw/index") || [];
    const f = idx.find((x) => x.version === clean(body.version, 20));
    if (!f) return json(404, { error: "No such version." });
    if (body.channel) f.channel = body.channel === "beta" ? "beta" : "stable";
    if (body.withdrawn != null) f.withdrawn = !!body.withdrawn;
    if (body.notes != null) f.notes = clean(body.notes, 600);
    await set("fw/index", idx);
    return json(200, { ok: true, firmware: f });
  }
  if (path === "/admin/releases" && method === "POST") {
    const cur2 = { ...RELEASE_DEFAULT, ...await get("sys/releases") || {} };
    for (const p of ["desktop", "mac", "android", "ios", "dairy_android", "dairy_ios", "web"]) {
      if (!body[p]) continue;
      const x = { ...cur2[p] };
      for (const f of ["version", "min", "url", "sha256", "notes"]) if (body[p][f] != null) x[f] = clean(body[p][f], f === "notes" ? 600 : 400);
      cur2[p] = x;
    }
    if (body.notice !== void 0) cur2.notice = body.notice && body.notice.text ? { text: clean(body.notice.text, 300), level: ["info", "warn", "bad"].includes(body.notice.level) ? body.notice.level : "info", t: now() } : null;
    await set("sys/releases", cur2);
    return json(200, { ok: true, releases: cur2 });
  }
  if (path === "/admin/mailcheck" && method === "POST") {
    const out = { configured: !!(env("BREVO_API_KEY") && env("BREVO_SENDER_EMAIL")) };
    if (out.configured) {
      try {
        const r = await fetch("https://api.brevo.com/v3/account", { headers: { "api-key": env("BREVO_API_KEY"), accept: "application/json" } });
        const a = await r.json().catch(() => ({}));
        out.account = r.ok ? { ok: true, plan: (a.plan || []).map((p) => p.type + (p.credits != null ? " (" + p.credits + " credits)" : "")).join(", ") } : { ok: false, error: a.message || "HTTP " + r.status };
        const r2 = await fetch("https://api.brevo.com/v3/senders", { headers: { "api-key": env("BREVO_API_KEY"), accept: "application/json" } });
        const sd = await r2.json().catch(() => ({}));
        const from = env("BREVO_SENDER_EMAIL").toLowerCase();
        const match = (sd.senders || []).find((x) => (x.email || "").toLowerCase() === from);
        out.sender = r2.ok ? { found: !!match, active: match ? !!match.active : false } : { error: sd.message || "HTTP " + r2.status };
      } catch (e) {
        out.account = { ok: false, error: e.message };
      }
      if (body.send) {
        try {
          await sendMail({ to: who, subject: "FeedGuard mail test", html: mailShell("Mail test", "<p>If you can read this, FeedGuard email works.</p>") });
          out.test = { ok: true, to: who };
        } catch (e) {
          out.test = { ok: false, error: e.message };
        }
      }
    }
    return json(200, { ok: true, ...out });
  }
  if (path === "/admin/broadcast" && method === "POST") {
    const subject = clean(body.subject, 150), text = clean(body.text, 5e3);
    if (!subject || text.length < 5) return json(400, { error: "Add a subject and a message." });
    const to = [];
    for (const k of await list("acct/")) {
      const a = await get(k);
      if (a && !a.revoked) to.push(a.email);
    }
    if (body.test) to.splice(0, to.length, who);
    let sent = 0, failed = [];
    for (const e of to) {
      try {
        await sendMail({
          to: e,
          subject,
          replyTo: env("FEEDGUARD_SUPPORT_EMAIL") || void 0,
          html: mailShell(subject, `<div style="white-space:pre-wrap">${esc(text)}</div>`)
        });
        sent++;
      } catch (err) {
        failed.push(e + ": " + err.message);
        if (failed.length > 3) break;
      }
    }
    return json(200, { ok: true, sent, failed, total: to.length });
  }
  if (path === "/admin/devices/config" && method === "POST") {
    const d = await get("dev/" + clean(body.id, 12));
    if (!d) return json(404, { error: "No such probe." });
    if (!applyConfig(d, body.config)) return json(400, { error: "Red limits must be higher than amber limits." });
    await set("dev/" + d.id, d);
    return json(200, { ok: true, device: publicDev(d) });
  }
  if (path === "/admin/orgs" && method === "GET") return json(200, { ok: true, orgs: (await all("org/")).sort((a, b) => a.name.localeCompare(b.name)) });
  if (path === "/admin/orgs" && method === "POST") {
    const old = body.id ? await get("org/" + clean(body.id, 24)) : null, name = clean(body.name, 80) || old?.name;
    if (body.id && !old) return json(404, { error: "No such co-op." });
    if (!name) return json(400, { error: "Give the co-op a name." });
    const staff = [...new Set((Array.isArray(body.staff) ? body.staff : old?.staff || []).map((e) => clean(e, 254).toLowerCase()).filter(isEmail))].slice(0, 200), o = { id: old?.id || now().toString(36) + rand(3), name, staff, created: old?.created || now() };
    for (const e of staff) {
      const x = await get("staff/" + e);
      if (x && x.org !== o.id) return json(409, { error: e + " is already in another co-op." });
    }
    for (const e of old?.staff || []) if (!staff.includes(e)) await del("staff/" + e);
    for (const e of staff) await set("staff/" + e, { org: o.id });
    await set("org/" + o.id, o);
    return json(200, { ok: true, org: o });
  }
  if (path === "/admin/orgs/delete" && method === "POST") {
    const o = await get("org/" + clean(body.id, 24));
    if (!o) return json(404, { error: "No such co-op." });
    for (const e of o.staff) await del("staff/" + e);
    await del("org/" + o.id);
    return json(200, { ok: true });
  }
  if (path === "/admin/alerts" && method === "GET") {
    const out = [];
    for (const k of await list("alert/")) for (const a of await get(k) || []) if (a.kind === "state") out.push({ ...a, owner: k.slice(6) });
    return json(200, { ok: true, alerts: out.sort((a, b) => b.t - a.t).slice(0, 300) });
  }
  if (path === "/admin/map" && method === "GET") return json(200, { ok: true, map: await villageMap(), mod: await get("sys/mapmod") || { hide: [], alias: {} }, opted_in: (await all("acct/")).filter((a) => a.map_opt_in).length });
  if (path === "/admin/map" && method === "POST") {
    const alias = {};
    for (const [a, b] of Object.entries(body.alias || {}).slice(0, 500)) if (norm(a) && norm(b) && norm(a) !== norm(b)) alias[norm(a)] = norm(b);
    const mod = { hide: (Array.isArray(body.hide) ? body.hide : []).map(norm).filter(Boolean).slice(0, 500), alias };
    await set("sys/mapmod", mod);
    await del("sys/map");
    return json(200, { ok: true, mod, map: await villageMap() });
  }
  if (path === "/admin/tickets" && method === "GET") {
    const out = [];
    for (const k of await list("ticket/")) {
      const x = await get(k);
      if (x) out.push(x);
    }
    out.sort((a, b) => b.t - a.t);
    return json(200, { ok: true, tickets: out });
  }
  if (path === "/admin/tickets/reply" && method === "POST") {
    const t = await get("ticket/" + clean(body.id, 20));
    if (!t) return json(404, { error: "No such ticket." });
    const text = clean(body.text, 5e3);
    if (text) {
      await sendMail({
        to: t.email,
        replyTo: env("FEEDGUARD_SUPPORT_EMAIL") || void 0,
        subject: `Re: [FeedGuard ${t.id}] ${t.topic}`,
        html: mailShell("Reply from FeedGuard support", `<div style="white-space:pre-wrap">${esc(text)}</div><hr style="border:0;border-top:1px solid #f2dfb8"><p style="color:#7a6a48;font-size:12px">Your message:</p><div style="white-space:pre-wrap;color:#7a6a48;font-size:12px">${esc(t.message)}</div>`)
      });
      t.replies.push({ t: now(), by: who, text });
    }
    if (body.status) t.status = body.status === "closed" ? "closed" : "open";
    await set("ticket/" + t.id, t);
    return json(200, { ok: true, ticket: t });
  }
  if (path === "/admin/audit" && method === "GET") {
    const keys = (await list("audit/")).sort().slice(-300).reverse();
    const out = [];
    for (const k of keys) {
      const x = await get(k);
      if (x) out.push(x);
    }
    return json(200, { ok: true, audit: out });
  }
  if (path === "/admin/admins") {
    if (method === "GET") return json(200, { ok: true, owner_is_you: role === "owner", fixed: fixedAdmins(), admins: await get("sys/admins") || [] });
    if (role !== "owner") return json(403, { error: "Only the owner can change administrators." });
    const e = clean(body.email, 254).toLowerCase();
    if (!isEmail(e)) return json(400, { error: "Invalid email." });
    let a = await get("sys/admins") || [];
    a = a.filter((x) => x.email !== e);
    if (!body.remove) a.push({ email: e, role: "admin", added: now(), by: who });
    await set("sys/admins", a);
    return json(200, { ok: true, admins: a });
  }
  if (path === "/admin/invites" && method === "GET") {
    const out = [];
    for (const k of await list("invite/")) {
      const x = await get(k);
      if (x) out.push(x);
    }
    out.sort((a, b) => b.t - a.t);
    return json(200, { ok: true, invites: out, owner: role === "owner" });
  }
  if (path === "/admin/invites" && method === "POST") {
    const email = clean(body.email, 254).toLowerCase(), name = clean(body.name, 80);
    const kind = body.kind === "admin" ? "admin" : body.kind === "both" ? "both" : "app";
    const note = clean(body.message, 1500);
    if (!isEmail(email)) return json(400, { error: "Enter a valid email address." });
    if (kind !== "app" && role !== "owner") return json(403, { error: "Only the owner can invite administrators." });
    let kitCode = null;
    if (kind !== "admin" && body.kit) {
      const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      const c = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => A[b % A.length]).join("");
      kitCode = "FG-" + c.slice(0, 4) + "-" + c.slice(4, 8) + "-" + c.slice(8, 12);
      await set("kit/" + await sha256("fgkit:FG" + c), { label: "Invite: " + email, slots: Math.min(20, Math.max(1, +body.slots || PAIR_SLOTS_DEFAULT)), created: now(), by: who });
    }
    if (kind !== "app") {
      let a = await get("sys/admins") || [];
      if (!a.find((x) => x.email === email)) a.push({ email, role: "admin", added: now(), by: who, invited: true });
      await set("sys/admins", a);
    }
    const first = name ? esc(name.split(" ")[0]) : "there";
    const appPart = kind !== "admin" ? `<p><b>Get the FeedGuard app</b> for Windows, Mac, Android or iPhone, then sign in with this email address (${esc(email)}) \u2014 we'll email you a 6-digit code each time.</p>
<p>${mailButton("https://feedguard-khetlabs.netlify.app/download/", "Download FeedGuard", "primary")}</p>
${kitCode ? `<p>Your kit activation code (Account \u2192 Activate kit):</p><p style="font:600 20px ui-monospace,Menlo,Consolas,monospace;letter-spacing:3px;color:${MAIL_BRAND.accent}">${kitCode}</p>` : ""}
<p>New to FeedGuard? <a href="https://feedguard-khetlabs.netlify.app/app/sim/">See the live simulation</a> or watch the <a href="https://feedguard-khetlabs.netlify.app/media/feedguard-setup.mp4">setup video</a>.</p>` : "";
    const adminPart = kind !== "app" ? `<p><b>You've been made a FeedGuard administrator.</b> Open the admin portal and sign in with this email address (${esc(email)}):</p>
<p>${mailButton("https://feedguard-khetlabs.netlify.app/admin/", "Open the admin portal", "secondary")}</p>` : "";
    try {
      await sendMail({
        to: email,
        replyTo: who,
        subject: kind === "app" ? "You're invited to FeedGuard" : kind === "admin" ? "You're invited to the FeedGuard admin portal" : "You're invited to FeedGuard and its admin portal",
        html: mailShell("You're invited to FeedGuard", `<p>Hi ${first},</p><p>${esc(who)} invited you to FeedGuard \u2014 a probe for cattle-feed sacks that warns you before mouldy feed reaches your animals.</p>
${note ? `${mailQuote(esc(note))}` : ""}${appPart}${adminPart}`)
      });
    } catch (e) {
      return json(502, { error: "Could not send the invite: " + e.message });
    }
    const id = Date.now().toString(36) + rand(3);
    const rec = { id, email, name, kind, kit: kitCode ? kitCode.slice(0, 7) + "-\u2026" : null, t: now(), by: who, sends: 1 };
    await set("invite/" + id, rec);
    return json(200, { ok: true, invite: rec, kit_code: kitCode });
  }
  if (path === "/admin/invites/resend" && method === "POST") {
    const x = await get("invite/" + clean(body.id, 20));
    if (!x) return json(404, { error: "No such invite." });
    try {
      await sendMail({
        to: x.email,
        replyTo: who,
        subject: "Reminder: you're invited to FeedGuard",
        html: mailShell("A reminder from FeedGuard", `<p>Hi ${esc(x.name ? x.name.split(" ")[0] : "there")},</p><p>Just a reminder that ${esc(x.by)} invited you to FeedGuard.</p>
${x.kind !== "admin" ? `<p><a href="https://feedguard-khetlabs.netlify.app/download/">Download the FeedGuard app</a> and sign in with ${esc(x.email)}.</p>` : ""}
${x.kind !== "app" ? `<p><a href="https://feedguard-khetlabs.netlify.app/admin/">Open the admin portal</a> and sign in with ${esc(x.email)}.</p>` : ""}`)
      });
    } catch (e) {
      return json(502, { error: "Could not send: " + e.message });
    }
    x.sends = (x.sends || 1) + 1;
    x.last = now();
    await set("invite/" + x.id, x);
    return json(200, { ok: true, invite: x });
  }
  if (path === "/admin/invites/delete" && method === "POST") {
    await del("invite/" + clean(body.id, 20));
    return json(200, { ok: true });
  }
  if (path === "/admin/signout" && method === "POST") {
    await del("sess/" + s.tokHash);
    return json(200, { ok: true });
  }
  return json(404, { error: "Not found", path });
}
var LOADER_COMPAT = 1;

// netlify/functions-src/api.mjs
globalThis.__fgBlobs = main_exports;
var env2 = (k) => globalThis.Netlify?.env?.get?.(k) ?? process.env[k];
var BASE = env2("FG_CODE_URL") || "https://hetanshharia.github.io/feedguard/server/";
var CHECK_MS = 6e4;
var cur = { id: "built-in", mod: core_exports };
var checked = 0;
var loading = null;
var sha2562 = async (t) => Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))).toString("hex");
async function compile(code, id) {
  const mod = await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
  if (typeof mod.default !== "function" || mod.LOADER_COMPAT !== 1) throw new Error("not a compatible server bundle");
  return { id, mod };
}
async function getText(url, ms) {
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: "no-store" });
    if (!r.ok) throw new Error(url + " " + r.status);
    return await r.text();
  } finally {
    clearTimeout(tm);
  }
}
async function refresh() {
  if (env2("FG_REMOTE_CODE") === "off") return;
  const store = getStore({ name: "feedguard", consistency: "strong" });
  try {
    const man = JSON.parse(await getText(BASE + "manifest.json?t=" + Date.now(), 2500));
    if (!man.sha256 || man.sha256 === cur.id) return;
    const code = await getText(BASE + man.file, 6e3);
    if (await sha2562(code) !== man.sha256) throw new Error("server bundle checksum mismatch");
    cur = await compile(code, man.sha256);
    globalThis.__fgCode = (man.commit || man.sha256.slice(0, 7)) + " from GitHub";
    try {
      const saved = await store.get("sys/code", { type: "json" });
      if (saved?.sha256 !== man.sha256) await store.setJSON("sys/code", { sha256: man.sha256, commit: man.commit, code, at: Date.now() });
    } catch {
    }
  } catch (e) {
    console.log("code refresh:", e.message);
    if (cur.mod === core_exports) {
      try {
        const saved = await store.get("sys/code", { type: "json" });
        if (saved?.code && await sha2562(saved.code) === saved.sha256) {
          cur = await compile(saved.code, saved.sha256);
          globalThis.__fgCode = (saved.commit || saved.sha256.slice(0, 7)) + " (saved copy)";
        }
      } catch (e2) {
        console.log("saved code:", e2.message);
      }
    }
  }
}
var api_default = async (req, context) => {
  if (Date.now() - checked > CHECK_MS) {
    checked = Date.now();
    loading = refresh().finally(() => {
      loading = null;
    });
  }
  if (loading && cur.mod === core_exports) await loading;
  return cur.mod.default(req, context);
};
var config = { path: "/api/*" };
export {
  config,
  api_default as default
};
