// The migrations' .sql files, bundled as strings by Babel's inline-import (babel.config.js).
declare module '*.sql' {
  const statements: string;
  export default statements;
}
