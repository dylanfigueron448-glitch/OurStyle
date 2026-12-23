import Foundation

private struct APIMessage: Encodable {
    let role: String
    let content: String
}

private struct ChatRequest: Encodable {
    let message: String
    let history: [APIMessage]
}

private struct ChatResponse: Decodable {
    let reply: String
}

private struct APIError: Decodable {
    let error: String
}

enum OurStyleClient {
    static func send(
        message: String,
        history: [ChatMessage],
        baseURL: String,
        apiKey: String
    ) async throws -> String {
        guard let base = URL(string: baseURL.trimmingCharacters(in: .whitespacesAndNewlines)),
              let scheme = base.scheme,
              scheme == "https" || scheme == "http",
              base.host != nil else {
            throw ClientError.invalidURL
        }

        let endpoint = base.appendingPathComponent("v1").appendingPathComponent("chat")
        var request = URLRequest(url: endpoint)
        request.httpMethod = "POST"
        request.timeoutInterval = 55
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(apiKey)", forHTTPHeaderField: "Authorization")

        let apiHistory = history.suffix(20).map {
            APIMessage(role: $0.role.rawValue, content: $0.content)
        }
        request.httpBody = try JSONEncoder().encode(
            ChatRequest(message: message, history: Array(apiHistory))
        )

        let (data, response) = try await URLSession.shared.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else {
            throw ClientError.invalidResponse
        }
        guard (200..<300).contains(httpResponse.statusCode) else {
            let apiError = try? JSONDecoder().decode(APIError.self, from: data)
            throw ClientError.server(apiError?.error ?? "La API respondió con error.")
        }
        return try JSONDecoder().decode(ChatResponse.self, from: data).reply
    }
}

private enum ClientError: LocalizedError {
    case invalidURL
    case invalidResponse
    case server(String)

    var errorDescription: String? {
        switch self {
        case .invalidURL:
            return "Introduce la URL válida de tu API."
        case .invalidResponse:
            return "La respuesta de la API no es válida."
        case .server(let message):
            return message
        }
    }
}
