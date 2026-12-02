import { metadataCorsOptionsRequestHandler, protectedResourceHandler } from "mcp-handler";

/**
 * RFC 9728 protected-resource metadata for the MCP endpoint at /api/mcp.
 * The resource is derived from this path (".../oauth-protected-resource/api/mcp" → "<origin>/api/mcp");
 * the authorization server is Supabase Auth's OAuth 2.1 server.
 */
function handler(req: Request) {
  const issuer = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`;
  return protectedResourceHandler({ authServerUrls: [issuer] })(req);
}

const options = metadataCorsOptionsRequestHandler();

export { handler as GET, options as OPTIONS };
