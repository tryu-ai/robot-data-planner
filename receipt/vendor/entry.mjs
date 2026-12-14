// SPDX-License-Identifier: Apache-2.0
// The offline build includes only the selected Parquet reader and codecs.
import {parquetMetadata,parquetRead,parquetReadObjects,snappyUncompress} from "hyparquet";
import {decompress} from "fzstd";
export {parquetMetadata,parquetRead,parquetReadObjects,snappyUncompress,decompress};
