export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = env.ALLOWED_ORIGIN || "*";
    const corsOrigin = allowed === "*" || origin === allowed ? (allowed === "*" ? "*" : origin) : "null";
    const cors = { "Access-Control-Allow-Origin": corsOrigin, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Vary": "Origin" };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (corsOrigin === "null") return Response.json({ error: "Origine non autorisée." }, { status: 403, headers: cors });
    if (new URL(request.url).pathname !== "/api/scan" || request.method !== "POST") return Response.json({ error: "Route introuvable." }, { status: 404, headers: cors });
    if (!env.GEMINI_API_KEY) return Response.json({ error: "Clé Gemini absente côté serveur." }, { status: 500, headers: cors });
    try {
      const body = await request.json();
      if (!body.image || !["image/jpeg", "image/png", "image/webp"].includes(body.mimeType)) return Response.json({ error: "Image absente ou format non pris en charge." }, { status: 400, headers: cors });
      if (body.image.length > 11_000_000) return Response.json({ error: "Image trop volumineuse (limite 8 Mo)." }, { status: 413, headers: cors });
      const prompt = `Tu analyses une fiche botanique photographiée. RÈGLE ABSOLUE : extrais UNIQUEMENT les valeurs qui sont visiblement surlignées en jaune sur l'image. Le texte imprimé non surligné sert uniquement à repérer les intitulés des rubriques et ne doit JAMAIS devenir une valeur. N'invente, ne complète et ne déduis aucune information. Si tu ne peux pas confirmer visuellement qu'une valeur est surlignée en jaune, laisse le champ vide. Ne remplis pas commonName, scientificName ni family : ils ne sont pas surlignés et seront saisis manuellement. Lis les valeurs jaunes dans leur contexte de rubrique, respecte les deux colonnes et les cases du tableau. Pour les mois, ne renvoie que les mois effectivement surlignés. Réponds uniquement au format JSON conforme au schéma. Les champs possibles sont geographicOrigin, habitat, description, soilType, soilPH, hardiness, growthRate, plantHabit, heightMin, heightMax, foliageType, foliageShape, foliageColor, flowerColor, floweringMonths, fruits, horticulturalUse. Pour les valeurs absentes, omets la propriété. Les valeurs doivent être des chaînes courtes en français. heightMin et heightMax : nombres seuls ou nombres avec unité si visible. floweringMonths : noms des mois séparés par des virgules.`;
      const schema = { type: "OBJECT", properties: Object.fromEntries(["geographicOrigin","habitat","description","soilType","soilPH","hardiness","growthRate","plantHabit","heightMin","heightMax","foliageType","foliageShape","foliageColor","flowerColor","floweringMonths","fruits","horticulturalUse"].map(k => [k,{type:"STRING"}])) };
      const api = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent";
      const result = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY }, body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }, { inline_data: { mime_type: body.mimeType, data: body.image } }] }], generationConfig: { responseMimeType: "application/json", responseSchema: schema, thinkingConfig: { thinkingLevel: "minimal" } } }) });
      const json = await result.json();
      if (!result.ok) return Response.json({ error: json.error?.message || `Erreur Gemini ${result.status}` }, { status: result.status, headers: cors });
      const text = json.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "{}";
      let fields; try { fields = JSON.parse(text); } catch { return Response.json({ error: "Gemini a renvoyé une réponse illisible." }, { status: 502, headers: cors }); }
      return Response.json({ fields, notes: "Les champs proposés doivent être vérifiés avant enregistrement." }, { headers: { ...cors, "Cache-Control": "no-store" } });
    } catch (e) { return Response.json({ error: e.message || "Erreur interne." }, { status: 500, headers: cors }); }
  }
};
