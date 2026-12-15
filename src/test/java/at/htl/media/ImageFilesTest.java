package at.htl.media;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class ImageFilesTest {
    @TempDir Path temp;

    @Test void linkedDirectoriesCannotEscapeOnReadOrCleanup() throws IOException {
        var root = Files.createDirectory(temp.resolve("uploads"));
        var outside = Files.createDirectory(temp.resolve("outside"));
        var full = Files.writeString(outside.resolve("file"), "outside");
        var preview = Files.writeString(outside.resolve("file.preview"), "outside");
        Files.createSymbolicLink(root.resolve("party1"), outside);
        for (String reference : new String[]{"party1/file", "../outside/file"}) {
            assertThrows(IOException.class, () -> ImageFiles.read(root.toString(), reference, true));
            assertThrows(IOException.class, () -> ImageFiles.remove(root.toString(), reference));
        }
        assertTrue(Files.exists(full));
        assertTrue(Files.exists(preview));
    }

    @Test void linkedOrCorruptPreviewFallsBackAndMissingFullIsUnavailable() throws IOException {
        var root = Files.createDirectory(temp.resolve("uploads"));
        Path full = Files.createFile(root.resolve("image"));
        Path preview = root.resolve("image.preview");
        Files.createSymbolicLink(preview, Files.createFile(temp.resolve("outside")));
        assertEquals(full, ImageFiles.read(root.toString(), "image", true));
        Files.delete(preview);
        Files.writeString(preview, "broken");
        assertEquals(full, ImageFiles.read(root.toString(), "image", true));
        Files.delete(full);
        assertNull(ImageFiles.read(root.toString(), "image", true));
        ImageFiles.remove(root.toString(), "image");
        assertFalse(Files.exists(preview));
    }
}
