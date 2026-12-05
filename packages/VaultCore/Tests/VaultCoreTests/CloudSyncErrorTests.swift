import XCTest
@testable import VaultCore

final class CloudSyncErrorTests: XCTestCase {
    func test_unsupported_snapshot_version_message_points_to_upgrade() {
        let error = CloudSyncError.unsupportedVersion(3)
        XCTAssertTrue(error.description.contains("0.2.3 or newer"))
        XCTAssertTrue(error.description.contains("unsupported sync bundle version: 3"))
    }
}
