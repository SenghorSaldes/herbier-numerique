export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const allowed = env.ALLOWED_ORIGIN || "*";
    const corsOrigin =
      allowed === "*" || origin === allowed
        ? (allowed === "*" ? "*" : origin)
        : "null";

    const cors = {
      "Access-Control-Allow-Origin": corsOrigin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors });
    }

    if (corsOrigin === "null") {
      return Response.json(
        { error: "Origine non autorisée." },
        { status: 403, headers: cors }
      );
    }

    if (
      new URL(request.url).pathname !== "/api/scan" ||
      request.method !== "POST"
    ) {
      return Response.json(
        { error: "Route introuvable." },
        { status: 404, headers: cors }
      );
    }

    if (!env.GEMINI_API_KEY) {
      return Response.json(
        { error: "Clé Gemini absente côté serveur." },
        { status: 500, headers: cors }
      );
    }

    try {
      const body = await request.json();

      if (
        !body.image ||
        !["image/jpeg", "image/png", "image/webp"].includes(body.mimeType)
      ) {
        return Response.json(
          { error: "Image absente ou format non pris en charge." },
          { status: 400, headers: cors }
        );
      }

      if (body.image.length > 11_000_000) {
        return Response.json(
          { error: "Image trop volumineuse (limite 8 Mo)." },
          { status: 413, headers: cors }
        );
      }

      const fieldNames = [
        "commonName", "scientificName", "family",
        "geographicOrigin", "habitat", "description", "soilType",
        "soilPH", "exposure", "hardiness", "growthRate",
        "propagation", "maintenance", "plantHabit", "heightMin",
        "heightMax", "foliageType", "foliageShape", "foliageColor",
        "flowerColor", "floweringMonths", "fruits", "horticulturalUse"
      ];

      const prompt = `
Tu analyses une fiche botanique photographiée.

RÈGLE 1 — IDENTIFICATION :
Lis directement le texte imprimé pour extraire commonName, scientificName et family.
Ces trois informations n'ont pas besoin d'être surlignées en jaune.
Ne les invente jamais et ne les déduis pas.

RÈGLE 2 — AUTRES INFORMATIONS :
Tous les autres champs doivent être extraits UNIQUEMENT si leur valeur est visiblement surlignée en jaune.
Le texte imprimé non surligné sert uniquement à repérer les intitulés.
Si une valeur n'est pas clairement surlignée en jaune, omets-la.

RÈGLES GÉNÉRALES :
- N'invente, ne complète et ne déduis aucune information.
- Respecte les intitulés des rubriques et les colonnes.
- Pour les mois, ne renvoie que les mois effectivement surlignés.
- Les valeurs doivent être des chaînes courtes en français.
- heightMin et heightMax : nombres seuls ou nombres avec unité si visible.
- floweringMonths : noms des mois séparés par des virgules.

CONFIANCE :
Pour chaque valeur extraite, indique un niveau de confiance :
"élevée", "moyenne" ou "faible".
La confiance concerne uniquement la lisibilité de l'information sur la photo.
N'indique aucune confiance pour un champ absent.

Réponds uniquement en JSON conforme au schéma.
Les informations sont dans les propriétés principales et les niveaux de confiance dans "confidence".
`;

      const schema = {
        type: "OBJECT",
        properties: {
          ...Object.fromEntries(
            fieldNames.map(key => [key, { type: "STRING" }])
          ),
          confidence: {
            type: "OBJECT",
            properties: Object.fromEntries(
              fieldNames.map(key => [key, { type: "STRING" }])
            )
          }
        }
      };

      const api =
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent";

      const result = await fetch(api, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": env.GEMINI_API_KEY
        },
        body: JSON.stringify({
          contents: [{
            role: "user",
            parts: [
              { text: prompt },
              {
                inline_data: {
                  mime_type: body.mimeType,
                  data: body.image
                }
              }
            ]
          }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: schema,
            thinkingConfig: { thinkingLevel: "minimal" }
          }
        })
      });

      const json = await result.json();

      if (!result.ok) {
        return Response.json(
          { error: json.error?.message || `Erreur Gemini ${result.status}` },
          { status: result.status, headers: cors }
        );
      }

      const responseText =
        json.candidates?.[0]?.content?.parts
          ?.map(part => part.text || "")
          .join("") || "{}";

      let parsed;
      try {
        parsed = JSON.parse(responseText);
      } catch {
        return Response.json(
          { error: "Gemini a renvoyé une réponse illisible." },
          { status: 502, headers: cors }
        );
      }

      const confidence = parsed.confidence || {};
      delete parsed.confidence;

      const fields = Object.fromEntries(
        Object.entries(parsed).filter(([key, value]) =>
          fieldNames.includes(key) &&
          typeof value === "string" &&
          value.trim() !== ""
        )
      );

      return Response.json(
        {
          fields,
          confidence,
          notes: "Les noms commun, scientifique et famille sont lus dans le texte imprimé. Les autres informations doivent être surlignées en jaune. Vérifie les propositions et leurs niveaux de confiance avant enregistrement."
        },
        {
          headers: {
            ...cors,
            "Cache-Control": "no-store"
          }
        }
      );
    } catch (error) {
      return Response.json(
        { error: error.message || "Erreur interne." },
        { status: 500, headers: cors }
      );
    }
  }
};
